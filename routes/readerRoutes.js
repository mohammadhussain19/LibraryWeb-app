import { Router } from "express";
import * as c from "../controllers/readerController.js";
import { requireAuth } from "../middleware/authMiddleware.js";
const r = Router();
r.get("/:bookId", requireAuth, c.requireAccess, c.stream);
r.get("/:bookId/progress", requireAuth, c.requireAccess, c.getProgress);
r.put("/:bookId/progress", requireAuth, c.requireAccess, c.saveProgress);
export default r;
