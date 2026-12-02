import express from "express";
import Maintenance from "../models/Maintenance.js";
import { requireAuth, requireRoles } from "../utils/auth.js";

const router = express.Router();
router.use(requireAuth);
router.get("/", async (_request, response, next) => {
  try {
    response.json(await Maintenance.find().populate("employee", "employeeName department").populate("asset", "assetTag name").populate("technician", "name").sort({ createdAt: -1 }).lean());
  } catch (error) { next(error); }
});
router.post("/", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try {
    const payload = { ...request.body, technician: request.user._id };
    if (payload.serviceScope === "device") delete payload.employee;
    response.status(201).json(await Maintenance.create(payload));
  } catch (error) { next(error); }
});
router.patch("/:id", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try {
    const payload = { ...request.body };
    if (payload.serviceScope === "device") delete payload.employee;
    const changes = payload.status === "completed" ? { ...payload, completedAt: new Date() } : payload;
    const record = await Maintenance.findByIdAndUpdate(request.params.id, changes, { new: true, runValidators: true });
    if (!record) return response.status(404).json({ message: "Maintenance record not found" });
    response.json(record);
  } catch (error) { next(error); }
});
router.delete("/:id", requireRoles("admin", "it_manager"), async (request, response, next) => {
  try {
    const record = await Maintenance.findByIdAndDelete(request.params.id);
    if (!record) return response.status(404).json({ message: "Maintenance record not found" });
    response.json({ message: "Maintenance record deleted" });
  } catch (error) { next(error); }
});
export default router;
