import mongoose from "mongoose";

const assetSchema = new mongoose.Schema(
  {
    assetTag: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    manufacturer: String,
    model: String,
    serialNumber: String,
    purchaseDate: Date,
    status: {
      type: String,
      enum: ["in_stock", "assigned", "maintenance", "retired", "lost"],
      default: "in_stock"
    },
    assignedEmployee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" },
    parentAsset: { type: mongoose.Schema.Types.ObjectId, ref: "Asset" },
    notes: String
  },
  { timestamps: true }
);

export default mongoose.model("Asset", assetSchema);
