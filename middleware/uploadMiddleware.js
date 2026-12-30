import multer from "multer";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { HttpError } from "./errorMiddleware.js";

const rules = {
  cover: {
    dir: "storage/covers",
    ext: [".jpg", ".jpeg", ".png", ".webp"],
  },
  epub: {
    dir: "storage/ebooks",
    ext: [".epub"],
  },
};
// To move to S3/R2, swap this disk storage (and sendFile in readerController) for an object-store adapter
export const uploadBookFiles = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, rules[file.fieldname].dir),
    filename: (req, file, cb) =>
      cb(null, randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    const r = rules[file.fieldname];
    const ok =
      r && r.ext.includes(path.extname(file.originalname).toLowerCase());
    cb(
      ok
        ? null
        : new HttpError(
            400,
            `Unsupported file type: ${file.mimetype || "unknown MIME"} (${path.extname(file.originalname).toLowerCase() || "no extension"})`,
          ),
      ok,
    );
  },
}).fields([
  { name: "cover", maxCount: 1 },
  { name: "epub", maxCount: 1 },
]);
