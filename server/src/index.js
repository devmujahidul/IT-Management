import "dotenv/config";
import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import employeeRoutes from "./routes/employeeRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import ipRoutes from "./routes/ipRoutes.js";
import assetRoutes from "./routes/assetRoutes.js";
import maintenanceRoutes from "./routes/maintenanceRoutes.js";
import brandingRoutes from "./routes/brandingRoutes.js";
import documentRoutes from "./routes/documentRoutes.js";
import exportRoutes from "./routes/exportRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 5000);
const speccyDirectory = path.resolve(__dirname, "..", process.env.SPECCY_DIR || "../speccy_xml");
const upload = multer({ dest: path.resolve(__dirname, "..", "uploads") });

app.set("speccyDirectory", speccyDirectory);
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "2mb" }));
app.use("/uploads", express.static(path.resolve(__dirname, "..", "uploads")));

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok", service: "it-management-server" });
});
app.use("/api/auth", authRoutes);
app.use("/api/employees", upload.single("report"), employeeRoutes);
app.use("/api/ip", ipRoutes);
app.use("/api/assets", assetRoutes);
app.use("/api/maintenance", maintenanceRoutes);
app.use("/api/branding", brandingRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/export", exportRoutes);
app.use((error, _request, response, _next) => {
  console.error(error);
  response.status(500).json({ message: "Request failed", detail: error.message });
});

async function start() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/it-management");
  app.listen(port, () => console.log(`IT Management API listening on http://localhost:${port}`));
}

start().catch((error) => {
  console.error("Unable to start server", error);
  process.exitCode = 1;
});
