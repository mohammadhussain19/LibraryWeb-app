import { Router } from "express";
import { createSession } from "../controllers/checkoutController.js";
import { requireAuth } from "../middleware/authMiddleware.js";
const r = Router();
r.post("/", requireAuth, createSession);
export default r;
