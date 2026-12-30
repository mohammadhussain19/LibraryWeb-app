import path from "node:path";
import { z } from "zod";
import Book from "../models/Book.js";
import Borrow from "../models/Borrow.js";
import User from "../models/User.js";
import { HttpError } from "../middleware/errorMiddleware.js";

export async function requireAccess(req, res, next) {
  const { bookId } = req.params;
  const owns = req.user.purchasedBooks.some((b) => b.equals(bookId));
  if (
    !owns &&
    !(await Borrow.exists({
      user: req.user._id,
      book: bookId,
      status: "active",
      awaitingPayment: { $ne: true },
      dueDate: { $gt: new Date() },
    }))
  )
    throw new HttpError(403, "Buy or borrow this book to read it");
  next();
}
export async function stream(req, res, next) {
  const book = await Book.findById(req.params.bookId).select("+epubPath");
  if (!book?.epubPath) throw new HttpError(404, "No ebook file for this book");
  // sendFile handles Range requests (206)
  res.sendFile(
    path.resolve("storage/ebooks", path.basename(book.epubPath)),
    {
      cacheControl: false,
      headers: {
        "Content-Type": "application/epub+zip",
        "Content-Disposition": 'inline; filename="book.epub"',
        "Cache-Control": "private, no-store",
      },
    },
    (err) => {
      if (err && !res.headersSent) next(err);
    },
  );
}
export function getProgress(req, res) {
  const entry = req.user.readingProgress.find((p) =>
    p.book.equals(req.params.bookId),
  );
  res.json({ locationCfi: entry?.locationCfi ?? null });
}
export async function saveProgress(req, res) {
  const { locationCfi } = z
    .object({ locationCfi: z.string().min(1).max(500) })
    .parse(req.body);
  const book = req.params.bookId;
  const found = await User.updateOne(
    { _id: req.user._id, "readingProgress.book": book },
    {
      $set: {
        "readingProgress.$.locationCfi": locationCfi,
        "readingProgress.$.updatedAt": new Date(),
      },
    },
  );
  if (!found.matchedCount)
    await User.updateOne(
      { _id: req.user._id, "readingProgress.book": { $ne: book } },
      {
        $push: {
          readingProgress: { book, locationCfi, updatedAt: new Date() },
        },
      },
    );
  res.json({ ok: true });
}
