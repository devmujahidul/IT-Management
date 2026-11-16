import express from "express";
import bwipjs from "bwip-js";
import path from "node:path";
import Employee from "../models/Employee.js";
import Counter from "../models/Counter.js";
import Asset from "../models/Asset.js";
import { IpAssignment, IpRange } from "../models/Network.js";
import { parseSpeccyDirectory, parseSpeccyFile } from "../services/speccyParser.js";
import { getBranding } from "../services/documentService.js";
import { requireAuth, requireRoles } from "../utils/auth.js";
import { rangeAddresses } from "../utils/ip.js";

const router = express.Router();
router.use(requireAuth);

async function nextEmployeeNumber() {
  const counter = await Counter.findOneAndUpdate(
    { key: "employee-number" },
    { $inc: { value: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const uniquePart = (10000 + counter.value).toString(36).toUpperCase();
  return `STL-${date}-${uniquePart}`;
}

async function ensureEmployeeNumber(employee) {
  if (employee.employeeNumber && /^STL-\d{8}-[A-Z0-9]+$/.test(employee.employeeNumber)) return employee;
  return Employee.findByIdAndUpdate(
    employee._id,
    { $set: { employeeNumber: await nextEmployeeNumber() } },
    { new: true, runValidators: true }
  );
}

async function barcodeData(employeeNumber) {
  const image = await bwipjs.toBuffer({ bcid: "code128", text: employeeNumber, scale: 3, height: 12, includetext: true, textxalign: "center" });
  return `data:image/png;base64,${image.toString("base64")}`;
}

async function syncEmployeeNetwork(employee) {
  const entries = employee.networkInterfaces || [];
  const find = (pattern) => entries.find((entry) => pattern.test(`${entry.name || ""} ${entry.value || ""}`));
  const ipAddress = find(/ipv4|ip address/i)?.value;
  const macAddress = find(/mac/i)?.value;
  if (!ipAddress) return;
  const range = (await IpRange.find().lean()).find((item) => rangeAddresses(item).includes(ipAddress));
  if (!range) return;
  await IpAssignment.findOneAndUpdate(
    { ipAddress },
    { $set: { range: range._id, macAddress: macAddress || "", deviceType: "computer", deviceName: employee.employeeName, employee: employee._id, status: "active" } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  await Employee.findByIdAndUpdate(employee._id, { ipAddress, macAddress: macAddress || "" });
}

function stickerMarkup(employee, barcode, branding) {
  const text = (value) => String(value || "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character]));
  const logo = branding.logoPath ? `<img class="logo" src="/uploads/${encodeURIComponent(path.basename(branding.logoPath))}" alt="${text(branding.companyName)} logo">` : "";
  return `<div class="sticker">${logo}<div class="company">${text(branding.companyName || "IT ASSET IDENTIFICATION")}</div><div class="address">${text(branding.address)}</div><div class="number">${text(employee.employeeNumber)}</div><div class="name">${text(employee.employeeName)}</div><div class="small">${text(employee.department || "Department not recorded")}${employee.assetTag ? ` | Asset: ${text(employee.assetTag)}` : ""}</div><img class="barcode" src="${barcode}" alt="${text(employee.employeeNumber)} barcode"><div class="officer">IT Officer (IT Engineering): ${text(branding.developerName || "Mujahidul Islam")} | ${text(branding.developerRole || "IT Engineering")}</div></div>`;
}

router.get("/", async (_request, response, next) => {
  try {
    const employees = await Employee.find().sort({ employeeName: 1 }).lean();
    const numberedEmployees = await Promise.all(employees.map(ensureEmployeeNumber));
    response.json(numberedEmployees);
  } catch (error) {
    next(error);
  }
});

router.post("/import", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try {
    const directory = request.app.get("speccyDirectory");
    const reports = request.file
      ? [await parseSpeccyFile(request.file.path)]
      : await parseSpeccyDirectory(directory);
    const imported = [];
    for (const report of reports) {
      const employee = await Employee.findOneAndUpdate(
        { sourceFile: report.sourceFile },
        { $set: report, $setOnInsert: { employeeNumber: await nextEmployeeNumber() } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      const numberedEmployee = await ensureEmployeeNumber(employee);
      await syncEmployeeNetwork(numberedEmployee);
      imported.push(numberedEmployee);
    }
    response.status(201).json({ count: imported.length, employees: imported });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", requireRoles("admin", "it_manager"), async (request, response, next) => {
  try {
    const allowed = ["employeeName", "designation", "department", "ipAddress", "macAddress", "assetTag", "status"];
    const update = Object.fromEntries(allowed.filter((field) => request.body[field] !== undefined).map((field) => [field, request.body[field]]));
    const employee = await Employee.findByIdAndUpdate(request.params.id, { $set: update }, { new: true, runValidators: true }).lean();
    if (!employee) return response.status(404).json({ message: "Employee not found" });
    response.json(employee);
  } catch (error) { next(error); }
});

router.delete("/:id", requireRoles("admin", "it_manager"), async (request, response, next) => {
  try {
    const employee = await Employee.findById(request.params.id);
    if (!employee) return response.status(404).json({ message: "Employee not found" });
    await IpAssignment.deleteMany({ employee: employee._id });
    await Asset.updateMany({ assignedEmployee: employee._id }, { $unset: { assignedEmployee: "" }, $set: { status: "in_stock" } });
    await employee.deleteOne();
    response.json({ message: "Employee profile deleted" });
  } catch (error) { next(error); }
});

router.get("/:id/barcode", async (request, response, next) => {
  try {
    const employee = await Employee.findById(request.params.id).lean();
    if (!employee) return response.status(404).json({ message: "Employee not found" });
    const assigned = await ensureEmployeeNumber(employee);
    response.type("image/png").send(await bwipjs.toBuffer({ bcid: "code128", text: assigned.employeeNumber, scale: 3, height: 12, includetext: true, textxalign: "center" }));
  } catch (error) { next(error); }
});

router.get("/:id/sticker", async (request, response, next) => {
  try {
    const employee = await Employee.findById(request.params.id).lean();
    if (!employee) return response.status(404).json({ message: "Employee not found" });
    const assigned = await ensureEmployeeNumber(employee);
    const branding = await getBranding();
    const barcode = await barcodeData(assigned.employeeNumber);
    response.type("html").send(`<!doctype html><html><head><title>${assigned.employeeNumber} asset tag</title><style>body{font-family:Arial;margin:24px}.sheet{display:flex;flex-wrap:wrap;gap:14px}.sticker{width:330px;height:190px;border:2px solid #183b59;padding:8px;text-align:center;break-inside:avoid}.logo{width:28px;height:28px;object-fit:contain;vertical-align:middle}.company{font-size:10px;letter-spacing:1px;color:#183b59;font-weight:bold}.address{font-size:8px;color:#5d6c7b;min-height:10px}.number{font-size:22px;font-weight:bold;color:#183b59;margin:4px}.name{font-size:15px;font-weight:bold}.small{font-size:11px;color:#526078;margin:3px}.barcode{max-width:290px;height:43px}.officer{font-size:7px;color:#526078;margin-top:3px}@media print{@page{size:A4;margin:12mm}body{margin:0}}</style></head><body><div class="sheet">${stickerMarkup(assigned, barcode, branding)}</div><script>window.print()</script></body></html>`);
  } catch (error) { next(error); }
});

router.get("/stickers/bulk", async (request, response, next) => {
  try {
    const ids = String(request.query.ids || "").split(",").filter(Boolean);
    if (!ids.length) return response.status(400).json({ message: "Select at least one employee" });
    const employees = await Employee.find({ _id: { $in: ids } }).sort({ employeeName: 1 }).lean();
    const branding = await getBranding();
    const stickers = [];
    for (const employee of employees) {
      const assigned = await ensureEmployeeNumber(employee);
      stickers.push(stickerMarkup(assigned, await barcodeData(assigned.employeeNumber), branding));
    }
    response.type("html").send(`<!doctype html><html><head><title>Employee asset tags</title><style>body{font-family:Arial;margin:0}.sheet{display:grid;grid-template-columns:1fr;gap:12px}.sticker{min-height:190px;border:2px solid #183b59;padding:8px;text-align:center;break-inside:avoid;page-break-after:always}.sticker:last-child{page-break-after:auto}.logo{width:28px;height:28px;object-fit:contain;vertical-align:middle}.company{font-size:10px;letter-spacing:1px;color:#183b59;font-weight:bold}.address{font-size:8px;color:#5d6c7b;min-height:10px}.number{font-size:22px;font-weight:bold;color:#183b59;margin:4px}.name{font-size:15px;font-weight:bold}.small{font-size:11px;color:#526078;margin:3px}.barcode{max-width:290px;height:43px}.officer{font-size:7px;color:#526078;margin-top:3px}@page{size:A4;margin:12mm}@media print{.sticker{page-break-inside:avoid}}</style></head><body><div class="sheet">${stickers.join("")}</div><script>window.print()</script></body></html>`);
  } catch (error) { next(error); }
});

export default router;
