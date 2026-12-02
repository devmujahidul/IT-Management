import express from "express";
import path from "node:path";
import Employee from "../models/Employee.js";
import Maintenance from "../models/Maintenance.js";
import { requireAuth, requireRoles } from "../utils/auth.js";
import { combineServiceRecords, getBranding, pdfFromEmployeeTag, renderEmployeeHtml, renderDeviceServiceAcknowledgeBody, renderServiceAcknowledgeBody, renderServiceTablesOnly, renderSpeccySections } from "../services/documentService.js";

const router = express.Router();
router.use(requireAuth);

router.get("/blank-service-tables", async (_request, response, next) => {
  try {
    const html = await renderEmployeeHtml({ employeeName: "", department: "" }, "Blank service record tables", renderServiceTablesOnly(), { barePrint: true });
    response.type("html").send(html);
  } catch (error) { next(error); }
});

router.get("/blank-device-service-tables", async (_request, response, next) => {
  try {
    const html = await renderEmployeeHtml({ employeeName: "", department: "" }, "Blank other device service tables", renderServiceTablesOnly(), { barePrint: true });
    response.type("html").send(html);
  } catch (error) { next(error); }
});

router.get("/blank-universal-service-form", async (_request, response, next) => {
  try {
    const html = await renderEmployeeHtml(
      {},
      "Universal IT Service Form",
      renderDeviceServiceAcknowledgeBody(),
      { deviceDocument: true, autoPrint: true }
    );
    response.type("html").send(html);
  } catch (error) { next(error); }
});

router.get("/device/:maintenanceId", async (request, response, next) => {
  try {
    const record = await Maintenance.findById(request.params.maintenanceId).lean();
    if (!record || record.serviceScope !== "device") return response.status(404).json({ message: "Device service record not found" });
    const html = await renderEmployeeHtml(
      { employeeName: record.deviceName || record.deviceType || "Unidentified device", department: record.location || "" },
      "Universal IT Service Form",
      renderDeviceServiceAcknowledgeBody(record),
      { deviceDocument: true, autoPrint: true }
    );
    response.type("html").send(html);
  } catch (error) { next(error); }
});

function collectReportEntries(sections, targetTitle, entries = []) {
  for (const section of sections || []) {
    if (section.title === targetTitle) {
      entries.push(...(section.entries || []));
      for (const entry of section.entries || []) collectReportEntries(entry.children, targetTitle, entries);
      collectReportEntries(section.sections, targetTitle, entries);
    } else {
      for (const entry of section.entries || []) collectReportEntries(entry.children, targetTitle, entries);
      collectReportEntries(section.sections, targetTitle, entries);
    }
  }
  return entries;
}

function selectedDetails(sections, sectionTitle, titles) {
  const entries = collectReportEntries(sections, sectionTitle);
  return titles.flatMap((title) => {
    const match = entries.find((entry) => entry.title.toLowerCase() === title.toLowerCase() && entry.value);
    return match ? [{ title: match.title, value: match.value }] : [];
  });
}

function specificationBody(employee, supersededBy = "") {
  const networkEntries = (employee.networkInterfaces || [])
    .filter((entry) => /mac|ipv4|ipv6|ip address|gateway|adapter|connection/i.test(`${entry.name} ${entry.value}`))
    .slice(0, 12)
    .map((entry) => ({ title: entry.name, value: entry.value }));
  const conciseSections = [
    { title: "Operating System", entries: [{ title: "Installed version", value: employee.summary?.["Operating System"] || "" }] },
    { title: "CPU", entries: [{ title: "Processor", value: employee.summary?.CPU || "" }, ...selectedDetails(employee.rawReport?.sections, "CPU", ["Cores", "Threads", "Socket", "Technology"])] },
    { title: "RAM", entries: [{ title: "Installed memory", value: employee.summary?.RAM || "" }, ...selectedDetails(employee.rawReport?.sections, "RAM", ["Manufacturer", "Part Number", "Serial Number", "Capacity", "Type"])] },
    { title: "Motherboard", entries: [{ title: "Model", value: employee.summary?.Motherboard || "" }, ...selectedDetails(employee.rawReport?.sections, "Motherboard", ["Manufacturer", "Version", "Chipset Model", "BIOS Version", "BIOS Date"])] },
    { title: "Graphics", entries: [{ title: "Display / graphics", value: employee.summary?.Graphics || "" }, ...selectedDetails(employee.rawReport?.sections, "Graphics", ["Manufacturer", "Model", "Memory", "Driver version", "Current Resolution"])] },
    { title: "Storage", entries: [{ title: "Primary storage", value: employee.summary?.Storage || "" }, ...selectedDetails(employee.rawReport?.sections, "Storage", ["Manufacturer", "Model", "Serial Number", "Capacity", "Interface", "Firmware Version Number"])] },
    { title: "Network", entries: networkEntries.length ? networkEntries : [{ title: "Network details", value: "Not reported" }] }
  ];
  const replacementReference = supersededBy
    ? `<div class="replacement-reference">SUPERSEDED — Newer information page: ${supersededBy}</div>`
    : "";
  return `<section class="print-page">${replacementReference}<h3>Asset identity</h3><div class="identity-grid"><div><strong>PC / specification number</strong><span class="specification-number">${employee.pcNumber || "Not assigned"}</span></div><div><strong>Employee</strong>${employee.employeeName}</div><div><strong>Designation</strong>${employee.designation || ""}</div><div><strong>Department</strong>${employee.department || ""}</div><div><strong>Asset tag</strong>${employee.assetTag || "Not assigned"}</div><div><strong>Employee number</strong>${employee.employeeNumber || "Not assigned"}</div><div><strong>Assigned IP</strong>${employee.ipAddress || "Not assigned"}</div></div><h3>Basic PC information</h3>${renderSpeccySections(conciseSections)}</section>`;
}

function stripDocumentBody(html) {
  return html.replace(/^.*?<body>/s, "").replace(/<\/body>.*$/s, "");
}

function specificationTagCard(employee, branding) {
  const text = (value) => String(value || "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character]));
  const network = employee.networkInterfaces || [];
  const findNetwork = (pattern, fallback) => network.find((entry) => pattern.test(`${entry.name || ""} ${entry.value || ""}`))?.value || fallback;
  const logo = branding.logoPath ? `<img class="spec-tag-logo" src="/uploads/${encodeURIComponent(path.basename(branding.logoPath))}" alt="">` : "";
  return `<article class="spec-tag-card">${logo}<div class="spec-tag-company">${text(branding.companyName || "Company")}</div><div class="spec-tag-address">${text(branding.address)}</div><h3>PC SPECIFICATION TAG</h3><strong class="spec-tag-number">${text(employee.pcNumber || employee.employeeNumber || "Not assigned")}</strong><strong class="spec-tag-name">${text(employee.employeeName)}</strong><span>${text(employee.department || "Department not recorded")}</span><div class="spec-tag-grid"><b>CPU</b><span>${text(employee.summary?.CPU || "Not reported")}</span><b>RAM</b><span>${text(employee.summary?.RAM || "Not reported")}</span><b>Storage</b><span>${text(employee.summary?.Storage || "Not reported")}</span><b>IP</b><span>${text(findNetwork(/ipv4|ip address/i, employee.ipAddress || "Not captured"))}</span><b>MAC</b><span>${text(findNetwork(/mac/i, employee.macAddress || "MAC not captured"))}</span></div><small>IT Officer (IT Engineering): ${text(branding.developerName || "Mujahidul Islam")} | ${text(branding.developerRole || "IT Engineering")}</small></article>`;
}

router.get("/bulk", async (request, response, next) => {
  try {
    const ids = String(request.query.ids || "").split(",").filter(Boolean);
    const type = ["service", "specification-tag"].includes(request.query.type) ? request.query.type : "specification";
    if (!ids.length) return response.status(400).json({ message: "Select at least one employee" });
    const employees = await Employee.find({ _id: { $in: ids } }).sort({ employeeName: 1 }).lean();
    if (!employees.length) return response.status(404).json({ message: "No employees found" });
    if (type === "specification-tag") {
      const branding = await getBranding();
      const cards = employees.map((employee) => specificationTagCard(employee, branding)).join("");
      response.type("html").send(`<!doctype html><html><head><title>PC specification tags</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Arial;margin:0;color:#183b59}.spec-tag-sheet{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;gap:12px;min-height:273mm}.spec-tag-card{height:129mm;border:2px solid #183b59;padding:10px;text-align:center;break-inside:avoid;display:flex;flex-direction:column;align-items:center}.spec-tag-card:nth-child(4n+1):not(:first-child){break-before:page}.spec-tag-logo{width:30px;height:30px;object-fit:contain}.spec-tag-company{font-size:11px;font-weight:bold;letter-spacing:.7px}.spec-tag-address{font-size:8px;color:#52657d;min-height:10px}.spec-tag-card h3{font-size:13px;margin:6px 0;color:#315d78}.spec-tag-number{font-size:18px}.spec-tag-name{font-size:14px;margin-top:3px}.spec-tag-card>span{font-size:9px;color:#52657d;margin:2px}.spec-tag-grid{width:100%;display:grid;grid-template-columns:62px 1fr;gap:3px 6px;text-align:left;margin:9px 0;font-size:9px}.spec-tag-grid b{color:#52657d}.spec-tag-grid span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.spec-tag-card small{margin-top:auto;font-size:7px;color:#52657d}</style></head><body><main class="spec-tag-sheet">${cards}</main><script>window.print()</script></body></html>`);
      return;
    }
    const documents = await Promise.all(employees.map((employee) => renderEmployeeHtml(
      employee,
      type === "service" ? "IT Service Acknowledge" : "PC Specification",
      type === "service" ? renderServiceAcknowledgeBody(employee) : specificationBody(employee)
    )));
    const first = documents[0];
    response.type("html").send(first.replace("</style>", ".bulk-employee-document{page-break-after:always}.bulk-employee-document:last-child{page-break-after:auto}</style>").replace(/<body>[\s\S]*<\/body>/, `<body>${documents.map((document) => `<div class="bulk-employee-document">${stripDocumentBody(document)}</div>`).join("")}</body>`));
  } catch (error) { next(error); }
});

router.get("/:employeeId/specification", async (request, response, next) => {
  try {
    const employee = await Employee.findById(request.params.employeeId).lean();
    if (!employee) return response.status(404).json({ message: "Employee not found" });
    const html = await renderEmployeeHtml(employee, "PC Specification", specificationBody(employee));
    if (request.query.format === "html") return response.type("html").send(html);
    await pdfFromEmployeeTag(employee, response);
  } catch (error) { next(error); }
});

router.get("/:employeeId/specification/:pcNumber", async (request, response, next) => {
  try {
    const employee = await Employee.findById(request.params.employeeId).lean();
    if (!employee) return response.status(404).json({ message: "Employee not found" });
    const version = (employee.specificationHistory || []).find((item) => item.pcNumber === request.params.pcNumber);
    if (!version) return response.status(404).json({ message: "PC specification history not found" });
    const historicalEmployee = { ...employee, ...version };
    const html = await renderEmployeeHtml(
      historicalEmployee,
      "Superseded PC Specification",
      specificationBody(historicalEmployee, version.supersededBy),
      { supersededBy: version.supersededBy }
    );
    if (request.query.format === "html") return response.type("html").send(html);
    await pdfFromEmployeeTag(historicalEmployee, response, { supersededBy: version.supersededBy });
  } catch (error) { next(error); }
});

router.get("/:employeeId/service-form", async (request, response, next) => {
  try {
    const employee = await Employee.findById(request.params.employeeId).lean();
    if (!employee) return response.status(404).json({ message: "Employee not found" });
    const records = await Maintenance.find({ employee: request.params.employeeId }).sort({ openedAt: 1, createdAt: 1 }).lean();
    const html = await renderEmployeeHtml(employee, "IT Service Acknowledge", renderServiceAcknowledgeBody(employee, combineServiceRecords(records)));
    response.type("html").send(html);
  } catch (error) { next(error); }
});

router.post("/:employeeId/service", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try {
    const record = await Maintenance.create({ ...request.body, employee: request.params.employeeId, technician: request.user._id });
    response.status(201).json(record);
  } catch (error) { next(error); }
});

router.get("/:employeeId/service/:maintenanceId", async (request, response, next) => {
  try {
    const [employee, record] = await Promise.all([Employee.findById(request.params.employeeId).lean(), Maintenance.findById(request.params.maintenanceId).lean()]);
    if (!employee || !record) return response.status(404).json({ message: "Service record not found" });
    const dayStart = new Date(record.openedAt);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const records = await Maintenance.find({ employee: request.params.employeeId, openedAt: { $gte: dayStart, $lt: dayEnd } }).sort({ openedAt: 1, createdAt: 1 }).lean();
    const html = await renderEmployeeHtml(employee, "IT Service Acknowledge", renderServiceAcknowledgeBody(employee, combineServiceRecords(records)));
    response.type("html").send(html);
  } catch (error) { next(error); }
});

router.get("/:employeeId/service/:maintenanceId/tables", async (request, response, next) => {
  try {
    const [employee, record] = await Promise.all([Employee.findById(request.params.employeeId).lean(), Maintenance.findById(request.params.maintenanceId).lean()]);
    if (!employee || !record) return response.status(404).json({ message: "Service record not found" });
    const dayStart = new Date(record.openedAt);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const records = await Maintenance.find({ employee: request.params.employeeId, openedAt: { $gte: dayStart, $lt: dayEnd } }).sort({ openedAt: 1, createdAt: 1 }).lean();
    const html = await renderEmployeeHtml(employee, "Service request and work records", renderServiceTablesOnly(combineServiceRecords(records)), { barePrint: true });
    response.type("html").send(html);
  } catch (error) { next(error); }
});
export default router;
