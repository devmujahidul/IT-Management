import express from "express";
import bwipjs from "bwip-js";
import Asset from "../models/Asset.js";
import { requireAuth, requireRoles } from "../utils/auth.js";

const router = express.Router();
router.use(requireAuth);
router.get("/", async (_request, response, next) => {
  try { response.json(await Asset.find().populate("assignedEmployee", "employeeName department").sort({ assetTag: 1 }).lean()); } catch (error) { next(error); }
});
router.post("/", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try { response.status(201).json(await Asset.create(request.body)); } catch (error) { next(error); }
});
router.patch("/:id", requireRoles("admin", "it_manager", "technician"), async (request, response, next) => {
  try {
    const asset = await Asset.findByIdAndUpdate(request.params.id, request.body, { new: true, runValidators: true });
    if (!asset) return response.status(404).json({ message: "Asset not found" });
    response.json(asset);
  } catch (error) { next(error); }
});
router.get("/:id/barcode", async (request, response, next) => {
  try {
    const asset = await Asset.findById(request.params.id).lean();
    if (!asset) return response.status(404).json({ message: "Asset not found" });
    const svg = await bwipjs.toBuffer({ bcid: "code128", text: asset.assetTag, scale: 3, height: 12, includetext: true, textxalign: "center" });
    response.type("image/png").send(svg);
  } catch (error) { next(error); }
});
router.get("/:id/sticker", async (request, response, next) => {
  try {
    const asset = await Asset.findById(request.params.id).populate("assignedEmployee", "employeeName").lean();
    if (!asset) return response.status(404).json({ message: "Asset not found" });
    const token = encodeURIComponent(request.query.token || "");
    response.type("html").send(`<!doctype html><html><head><title>${asset.assetTag} sticker</title><style>body{font-family:Arial;margin:24px}.sticker{width:360px;border:2px solid #172033;border-radius:10px;padding:14px;text-align:center}.sticker img{max-width:320px}.tag{font-size:20px;font-weight:bold}.small{font-size:12px;color:#526078}</style></head><body><div class="sticker"><div class="tag">${asset.assetTag}</div><div>${asset.name}</div><div class="small">${asset.type} | ${asset.model || ""}</div><div class="small">Assigned to: ${asset.assignedEmployee?.employeeName || "Unassigned"}</div><img src="/api/assets/${asset._id}/barcode?token=${token}" alt="Barcode"></div><script>window.print()</script></body></html>`);
  } catch (error) { next(error); }
});
export default router;
