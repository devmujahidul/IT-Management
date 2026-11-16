import bcrypt from "bcryptjs";
import express from "express";
import User from "../models/User.js";
import { requireAuth, requireRoles, signUser } from "../utils/auth.js";

const router = express.Router();
const firstRunSetupEnabled = () => ["1", "true", "yes", "on"].includes(String(process.env.ENABLE_FIRST_RUN_SETUP || "").toLowerCase());

router.get("/setup-availability", (_request, response) => {
  response.json({ enabled: firstRunSetupEnabled() });
});

router.post("/setup", async (request, response, next) => {
  try {
    if (!firstRunSetupEnabled()) return response.status(403).json({ message: "Initial setup is disabled by server configuration" });
    if (await User.exists({})) return response.status(409).json({ message: "Initial setup is already complete" });
    const { name, email, password } = request.body;
    if (!name || !email || !password || password.length < 8) {
      return response.status(400).json({ message: "Name, email, and an 8-character password are required" });
    }
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12), role: "admin" });
    response.status(201).json({ token: signUser(user), user: { id: user._id, name, email, role: user.role } });
  } catch (error) { next(error); }
});

router.post("/login", async (request, response, next) => {
  try {
    const user = await User.findOne({ email: request.body.email?.toLowerCase() });
    if (!user || !user.active || !(await bcrypt.compare(request.body.password || "", user.passwordHash))) {
      return response.status(401).json({ message: "Invalid email or password" });
    }
    response.json({ token: signUser(user), user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (error) { next(error); }
});

router.get("/me", requireAuth, (request, response) => response.json(request.user));
router.get("/users", requireAuth, requireRoles("admin"), async (_request, response, next) => {
  try { response.json(await User.find().select("-passwordHash").sort({ name: 1 }).lean()); } catch (error) { next(error); }
});
router.post("/users", requireAuth, requireRoles("admin"), async (request, response, next) => {
  try {
    const { name, email, password, role } = request.body;
    const user = await User.create({ name, email, role, passwordHash: await bcrypt.hash(password, 12) });
    response.status(201).json({ id: user._id, name: user.name, email: user.email, role: user.role });
  } catch (error) { next(error); }
});

export default router;
