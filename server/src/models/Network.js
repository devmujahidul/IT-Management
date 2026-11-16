import mongoose from "mongoose";

const ipRangeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    cidr: String,
    startIp: String,
    endIp: String,
    gateway: String,
    dnsServers: [String],
    speedLimit: {
      downloadMbps: Number,
      uploadMbps: Number,
      mode: { type: String, enum: ["recorded", "enforced"], default: "recorded" }
    },
    notes: String
  },
  { timestamps: true }
);

const ipAssignmentSchema = new mongoose.Schema(
  {
    ipAddress: { type: String, required: true, unique: true },
    macAddress: String,
    hostname: String,
    deviceType: { type: String, default: "computer" },
    deviceName: String,
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" },
    range: { type: mongoose.Schema.Types.ObjectId, ref: "IpRange", required: true },
    status: {
      type: String,
      enum: ["active", "reserved", "free", "blocked"],
      default: "active"
    },
    notes: String
  },
  { timestamps: true }
);

export const IpRange = mongoose.model("IpRange", ipRangeSchema);
export const IpAssignment = mongoose.model("IpAssignment", ipAssignmentSchema);
