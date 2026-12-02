import express from "express";
import { IpAssignment, IpRange } from "../models/Network.js";
import Employee from "../models/Employee.js";
import { addressRangeDetails, cidrDetails, rangeAddresses } from "../utils/ip.js";
import { requireAuth, requireRoles } from "../utils/auth.js";
import { extractNetworkInfo } from "../services/speccyParser.js";

const router = express.Router();
router.use(requireAuth);

function normalizeIp(value) {
  const match = String(value || "").match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/);
  return match ? match[0] : "";
}

router.get("/summary", async (_request, response, next) => {
  try {
    const [ranges, assignments] = await Promise.all([IpRange.find().lean(), IpAssignment.find().populate("employee", "employeeName employeeNumber").lean()]);
    const employees = await Employee.find().select("employeeName employeeNumber department ipAddress macAddress networkInterfaces rawReport.sections").lean();
    await Promise.all(assignments.map((assignment) => {
      if (!assignment.employee) return Promise.resolve();
      if (assignment.status === "free") {
        return Employee.findByIdAndUpdate(assignment.employee, { $unset: { ipAddress: "", macAddress: "" } });
      }
      const update = {};
      if (assignment.ipAddress) update.ipAddress = assignment.ipAddress;
      if (assignment.macAddress) update.macAddress = assignment.macAddress;
      return Object.keys(update).length ? Employee.findByIdAndUpdate(assignment.employee, { $set: update }) : Promise.resolve();
    }));
    const capacity = ranges.reduce((sum, range) => sum + rangeAddresses(range).length, 0);
    const employeeNetworks = employees.map((employee) => {
      const stored = employee.networkInterfaces || [];
      const entries = stored.length ? stored : extractNetworkInfo(employee.rawReport?.sections).networkInterfaces;
      const find = (pattern, fallback = "") => entries.find((entry) => pattern.test(`${entry.name || ""} ${entry.value || ""}`))?.value || fallback;
      return {
        employee: employee._id,
        employeeName: employee.employeeName,
        employeeNumber: employee.employeeNumber,
        department: employee.department,
        ipAddress: normalizeIp(find(/ipv4|ip address/i, employee.ipAddress || "")),
        macAddress: find(/mac/i, employee.macAddress || ""),
        adapter: find(/connected through|adapter|interface|connection/i),
        gateway: find(/gateway/i),
        source: entries.length ? "Speccy Network" : "Manual record"
      };
    }).filter((item) => item.ipAddress || item.macAddress || item.adapter || item.gateway);
    const configuredAddresses = new Set(ranges.flatMap((range) => rangeAddresses(range)));
    const usedIps = new Set(
      assignments
        .filter((item) => item.status !== "free")
        .map((item) => normalizeIp(item.ipAddress))
        .filter((ipAddress) => configuredAddresses.has(ipAddress))
    );
    employeeNetworks
      .filter((item) => configuredAddresses.has(item.ipAddress))
      .forEach((item) => usedIps.add(item.ipAddress));
    const used = usedIps.size;
    const availableIps = ranges.flatMap((range) => rangeAddresses(range)
      .filter((ipAddress) => !usedIps.has(ipAddress))
      .map((ipAddress) => ({
        ipAddress,
        range: range.name,
        gateway: range.gateway || "",
        downloadMbps: range.speedLimit?.downloadMbps ?? null,
        uploadMbps: range.speedLimit?.uploadMbps ?? null
      })));
    response.json({ ranges, assignments, employeeNetworks, availableIps, total: capacity, used, free: availableIps.length });
  } catch (error) { next(error); }
});

router.post("/ranges", requireRoles("admin", "it_manager"), async (request, response, next) => {
  try {
    const { name, startIp, endIp, gateway, speedLimit, notes } = request.body;
    const details = startIp && endIp ? addressRangeDetails(startIp, endIp) : cidrDetails(request.body.cidr);
    const range = await IpRange.create({ name, startIp, endIp, cidr: request.body.cidr || undefined, gateway, speedLimit, notes });
    response.status(201).json({ range, details });
  } catch (error) { next(error); }
});

router.patch("/ranges/:id", requireRoles("admin", "it_manager"), async (request, response, next) => {
  try {
    const current = await IpRange.findById(request.params.id);
    if (!current) return response.status(404).json({ message: "IP range not found" });
    const { name, startIp, endIp, cidr, gateway, speedLimit, notes } = request.body;
    const hasExplicitRange = Boolean(startIp || endIp);
    if (hasExplicitRange && (!startIp || !endIp)) {
      return response.status(400).json({ message: "Both starting and ending IP are required" });
    }
    const details = hasExplicitRange ? addressRangeDetails(startIp, endIp) : cidrDetails(cidr);
    const nextRange = { ...current.toObject(), startIp, endIp, cidr };
    const addresses = new Set(rangeAddresses(nextRange));
    const assignments = await IpAssignment.find({ range: current._id }).select("ipAddress").lean();
    if (assignments.some((assignment) => !addresses.has(assignment.ipAddress))) {
      return response.status(409).json({ message: "The range cannot exclude IPs that are already assigned" });
    }
    const update = { name, gateway, speedLimit, notes };
    if (hasExplicitRange) {
      update.startIp = startIp;
      update.endIp = endIp;
      update.$unset = { cidr: "" };
    } else {
      update.cidr = cidr;
      update.$unset = { startIp: "", endIp: "" };
    }
    const range = await IpRange.findByIdAndUpdate(request.params.id, update, { new: true, runValidators: true });
    response.json({ range, details });
  } catch (error) { next(error); }
});

router.delete("/ranges/:id", requireRoles("admin", "it_manager"), async (request, response, next) => {
  try {
    const range = await IpRange.findById(request.params.id);
    if (!range) return response.status(404).json({ message: "IP range not found" });
    const assignmentCount = await IpAssignment.countDocuments({ range: range._id });
    if (assignmentCount) {
      return response.status(409).json({ message: "Remove or reassign all IP assignments before deleting this range" });
    }
    await range.deleteOne();
    response.json({ message: "IP range deleted" });
  } catch (error) { next(error); }
});

router.post("/assignments", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try {
    const { range, ipAddress } = request.body;
    const rangeRecord = await IpRange.findById(range);
    if (!rangeRecord) return response.status(404).json({ message: "IP range not found" });
    if (!rangeAddresses(rangeRecord).includes(ipAddress)) {
      return response.status(400).json({ message: "IP address is outside the selected usable range" });
    }
    const assignment = await IpAssignment.create(request.body);
    if (assignment.employee) {
      const update = { ipAddress: assignment.ipAddress };
      if (assignment.macAddress) update.macAddress = assignment.macAddress;
      await Employee.findByIdAndUpdate(assignment.employee, { $set: update });
    }
    response.status(201).json(assignment);
  } catch (error) { next(error); }
});

router.patch("/assignments/:id", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try {
    const previous = await IpAssignment.findById(request.params.id).lean();
    if (!previous) return response.status(404).json({ message: "IP assignment not found" });
    const assignment = await IpAssignment.findByIdAndUpdate(request.params.id, request.body, { new: true, runValidators: true });
    if (previous.employee && (previous.employee.toString() !== String(assignment.employee || "") || assignment.status === "free")) {
      await Employee.findByIdAndUpdate(previous.employee, { $unset: { ipAddress: "", macAddress: "" } });
    }
    if (assignment.employee && assignment.status !== "free") {
      const update = { ipAddress: assignment.ipAddress };
      if (assignment.macAddress) update.macAddress = assignment.macAddress;
      await Employee.findByIdAndUpdate(assignment.employee, { $set: update });
    }
    response.json(assignment);
  } catch (error) { next(error); }
});

router.delete("/assignments/:id", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try {
    const assignment = await IpAssignment.findById(request.params.id).lean();
    if (!assignment) return response.status(404).json({ message: "IP assignment not found" });
    await IpAssignment.findByIdAndDelete(request.params.id);
    if (assignment.employee) {
      await Employee.findByIdAndUpdate(assignment.employee, { $unset: { ipAddress: "", macAddress: "" } });
    }
    response.json({ message: "IP assignment deleted" });
  } catch (error) { next(error); }
});

router.get("/available/:rangeId", async (request, response, next) => {
  try {
    const range = await IpRange.findById(request.params.rangeId);
    if (!range) return response.status(404).json({ message: "IP range not found" });
    const assignments = await IpAssignment.find({ range: range._id }).select("ipAddress").lean();
    const used = new Set(assignments.map((item) => item.ipAddress));
    response.json(rangeAddresses(range).filter((ip) => !used.has(ip)));
  } catch (error) { next(error); }
});

export default router;
