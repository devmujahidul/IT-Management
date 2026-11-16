import express from "express";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Branding from "../models/Branding.js";
import { getBranding } from "../services/documentService.js";
import { requireAuth, requireRoles } from "../utils/auth.js";

const router = express.Router();
const uploadDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "uploads");
const upload = multer({ dest: uploadDirectory });
router.use(requireAuth);
router.get("/", async (_request, response, next) => {
  try { response.json(await getBranding()); } catch (error) { next(error); }
});
router.put("/", requireRoles("admin"), upload.single("logo"), async (request, response, next) => {
  try {
    const changes = { ...request.body };
    if (request.file) changes.logoPath = request.file.path;
    response.json(await Branding.findOneAndUpdate({ key: "default" }, changes, { upsert: true, new: true, setDefaultsOnInsert: true }));
  } catch (error) { next(error); }
});
export default router;
