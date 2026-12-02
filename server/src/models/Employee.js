import mongoose from "mongoose";

const componentSchema = new mongoose.Schema(
  {
    category: { type: String, required: true },
    name: { type: String, required: true },
    serialNumber: String,
    details: mongoose.Schema.Types.Mixed
  },
  { _id: false }
);

const specificationHistorySchema = new mongoose.Schema(
  {
    pcNumber: { type: String, required: true },
    sourceFile: String,
    speccyCapturedAt: Date,
    summary: mongoose.Schema.Types.Mixed,
    components: [componentSchema],
    networkInterfaces: [mongoose.Schema.Types.Mixed],
    rawReport: mongoose.Schema.Types.Mixed,
    assetTag: String,
    ipAddress: String,
    macAddress: String,
    supersededAt: { type: Date, required: true },
    supersededBy: { type: String, required: true }
  },
  { _id: false }
);

const employeeSchema = new mongoose.Schema(
  {
    employeeName: { type: String, required: true, index: true },
    employeeNumber: { type: String, unique: true, sparse: true, index: true },
    pcNumber: { type: String, unique: true, sparse: true, index: true },
    designation: String,
    department: String,
    sourceFile: { type: String, required: true, unique: true },
    ipAddress: String,
    macAddress: String,
    assetTag: { type: String, unique: true, sparse: true },
    status: {
      type: String,
      enum: ["assigned", "available", "retired", "maintenance"],
      default: "assigned"
    },
    speccyCapturedAt: Date,
    specificationHistory: [specificationHistorySchema],
    summary: mongoose.Schema.Types.Mixed,
    components: [componentSchema],
    networkInterfaces: [mongoose.Schema.Types.Mixed],
    rawReport: mongoose.Schema.Types.Mixed
  },
  { timestamps: true }
);

export default mongoose.model("Employee", employeeSchema);
