import mongoose from "mongoose";

const brandingSchema = new mongoose.Schema(
  {
    key: { type: String, default: "default", unique: true },
    companyName: { type: String, default: "Your Company" },
    address: String,
    tagline: String,
    logoPath: String,
    developerName: { type: String, default: "Mujahidul Islam" },
    developerRole: { type: String, default: "IT Officer (IT Engineering)" },
    developerContact: { type: String, default: "01608864209" }
  },
  { timestamps: true }
);

export default mongoose.model("Branding", brandingSchema);
