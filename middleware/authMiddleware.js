import jwt from "jsonwebtoken";
import User from "../models/User.js";
// cookie "token" -> verified JWT -> fresh User document -> req.user
export async function requireAuth(req, res, next) {
  let token;
  try {
    token = jwt.verify(req.cookies.token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch {
    return res.status(401).json({ error: "Please log in" });
  }
  req.user = await User.findById(token.sub);
  if (!req.user || (token.ver ?? 0) !== req.user.tokenVersion)
    return res.status(401).json({ error: "Please log in" });
  next();
}
export const requireRole = (role) => (req, res, next) =>
  req.user?.role === role
    ? next()
    : res.status(403).json({ error: "Forbidden" });
