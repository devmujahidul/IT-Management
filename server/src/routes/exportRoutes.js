import express from "express";
import ExcelJS from "exceljs";
import Employee from "../models/Employee.js";
import Asset from "../models/Asset.js";
import { IpAssignment, IpRange } from "../models/Network.js";
import Maintenance from "../models/Maintenance.js";
import { requireAuth } from "../utils/auth.js";

const router = express.Router();
router.get("/workbook", requireAuth, async (_request, response, next) => {
  try {
    const [employees, ranges, assignments, assets, maintenance] = await Promise.all([
      Employee.find().lean(), IpRange.find().lean(), IpAssignment.find().populate("employee", "employeeName").lean(),
      Asset.find().populate("assignedEmployee", "employeeName").lean(), Maintenance.find().populate("employee", "employeeName").lean()
    ]);
    const workbook = new ExcelJS.Workbook();
    const add = (name, rows) => {
      const worksheet = workbook.addWorksheet(name);
      if (rows.length) {
        worksheet.columns = Object.keys(rows[0]).map((key) => ({ header: key, key }));
        worksheet.addRows(rows);
        worksheet.getRow(1).font = { bold: true };
        worksheet.columns.forEach((column) => { column.width = Math.min(42, Math.max(12, column.header.length + 2)); });
      }
    };
    add("Employees", employees.map(({ employeeName, designation, department, assetTag, status, summary }) => ({ employeeName, designation, department, assetTag, status, ...summary })));
    add("IP Ranges", ranges);
    add("IP Assignments", assignments.map(({ ipAddress, macAddress, hostname, deviceType, deviceName, status, employee }) => ({ ipAddress, macAddress, hostname, deviceType, deviceName, status, employee: employee?.employeeName || "" })));
    add("Assets", assets.map(({ assetTag, type, name, manufacturer, model, serialNumber, status, assignedEmployee }) => ({ assetTag, type, name, manufacturer, model, serialNumber, status, employee: assignedEmployee?.employeeName || "" })));
    add("Maintenance", maintenance.map(({ issue, diagnosis, status, openedAt, completedAt, employee }) => ({ issue, diagnosis, status, openedAt, completedAt, employee: employee?.employeeName || "" })));
    const buffer = await workbook.xlsx.writeBuffer();
    response.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", "attachment; filename=it-management-export.xlsx");
    response.send(buffer);
  } catch (error) { next(error); }
});
export default router;
