import mongoose from "mongoose";

const itemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true },
    action: { type: String, enum: ["repaired", "replaced", "serviced", "inspected"], required: true },
    serialNumber: String,
    asset: { type: mongoose.Schema.Types.ObjectId, ref: "Asset" },
    employeeSignature: String,
    technicianSignature: String,
    employeeSignedAt: Date,
    technicianSignedAt: Date,
    notes: String
  },
  { _id: true }
);

const assessmentSchema = new mongoose.Schema(
  {
    date: Date,
    request: String,
    diagnosis: String,
    status: { type: String, enum: ["open", "in_progress", "completed", "cancelled"], default: "open" },
    completedDate: Date
  },
  { _id: false }
);

const maintenanceSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    asset: { type: mongoose.Schema.Types.ObjectId, ref: "Asset" },
    issue: { type: String, required: true },
    diagnosis: String,
    assessmentRows: [assessmentSchema],
    status: { type: String, enum: ["open", "in_progress", "completed", "cancelled"], default: "open" },
    openedAt: { type: Date, default: Date.now },
    completedAt: Date,
    items: [itemSchema],
    technician: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    attachments: [{ name: String, path: String }]
  },
  { timestamps: true }
);

export default mongoose.model("Maintenance", maintenanceSchema);
