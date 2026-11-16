import jwt from "jsonwebtoken";
import User from "../models/User.js";

const secret = process.env.JWT_SECRET || "change-this-development-secret";

export function signUser(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, secret, { expiresIn: "8h" });
}

export async function requireAuth(request, response, next) {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, "") || request.query.token;
  if (!token) return response.status(401).json({ message: "Authentication required" });
  try {
    const payload = jwt.verify(token, secret);
    request.user = await User.findById(payload.sub).select("-passwordHash");
    if (!request.user?.active) return response.status(401).json({ message: "User is inactive" });
    next();
  } catch (error) {
    return response.status(401).json({ message: "Invalid or expired token" });
  }
}

export function requireRoles(...roles) {
  return (request, response, next) => {
    if (!request.user || !roles.includes(request.user.role)) {
      return response.status(403).json({ message: "Insufficient permissions" });
    }
    next();
  };
}
