import { Router } from "express";
import * as c from "../controllers/bookController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { uploadBookFiles } from "../middleware/uploadMiddleware.js";
const r = Router();
const admin = [requireAuth, requireRole("admin")];
r.get("/", c.list);
r.get("/:id", c.get);
r.post("/", admin, c.create);
r.patch("/:id", admin, c.update);
r.delete("/:id", admin, c.remove);
r.post("/:id/files", admin, uploadBookFiles, c.uploadFiles);
r.route("/:id/wishlist")
  .post(requireAuth, c.wishlist)
  .delete(requireAuth, c.wishlist);
export default r;
