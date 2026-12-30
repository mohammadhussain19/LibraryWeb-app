import { z } from "zod";
import { open, unlink } from "node:fs/promises";
import path from "node:path";
import Transaction from "../models/Transaction.js";
import User from "../models/User.js";
import Book from "../models/Book.js";
import { HttpError } from "../middleware/errorMiddleware.js";

const publicBook = ({ epubPath, ...b }) => ({
  ...b,
  hasEbook: Boolean(epubPath),
});
const int = z.number().int().min(0);
const bookSchema = z.object({
  title: z.string().min(1),
  author: z.string().min(1),
  category: z.string().optional(),
  synopsis: z.string().optional(),
  priceCents: int,
  borrowFeeCents: int,
  totalCopies: int,
});
export async function list(req, res) {
  const q = z
    .object({
      search: z.string().max(100).optional(),
      category: z.string().optional(),
      available: z.enum(["true"]).optional(),
    })
    .parse(req.query);
  const filter = {};
  if (q.search) {
    const re = new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ title: re }, { author: re }];
  }
  if (q.category) filter.category = q.category;
  if (q.available) filter.availableCopies = { $gt: 0 };
  const books = await Book.find(filter)
    .select("+epubPath")
    .sort("title")
    .limit(100)
    .lean();
  res.json({ books: books.map(publicBook) });
}
export async function get(req, res) {
  const book = await Book.findById(req.params.id).select("+epubPath").lean();
  if (!book) throw new HttpError(404, "Book not found");
  res.json({ book: publicBook(book) });
}
export async function create(req, res) {
  const data = bookSchema.parse(req.body);
  res.status(201).json({
    book: await Book.create({ ...data, availableCopies: data.totalCopies }),
  });
}
export async function update(req, res) {
  const { totalCopies, ...data } = bookSchema.partial().parse(req.body);
  const filter = { _id: req.params.id };
  const change = [
    {
      $set: Object.fromEntries(
        Object.entries(data).map(([k, v]) => [k, { $literal: v }]),
      ),
    },
  ];
  if (totalCopies !== undefined) {
    // Cannot drop the total below the number currently on loan
    filter.$expr = {
      $lte: [{ $subtract: ["$totalCopies", "$availableCopies"] }, totalCopies],
    };
    change[0].$set.totalCopies = totalCopies;
    change[0].$set.availableCopies = {
      $add: ["$availableCopies", { $subtract: [totalCopies, "$totalCopies"] }],
    };
  }
  if (!Object.keys(change[0].$set).length)
    throw new HttpError(400, "Nothing to update");
  const book = await Book.findOneAndUpdate(filter, change, { new: true });
  if (!book)
    throw new HttpError(409, "Book missing, or total is below copies on loan");
  res.json({ book });
}
export async function remove(req, res) {
  if (
    await Transaction.exists({
      books: req.params.id,
      status: "paid",
      kind: { $ne: "borrow" },
    })
  )
    throw new HttpError(409, "Readers own this book");
  const book = await Book.findOneAndDelete({
    _id: req.params.id,
    $expr: { $eq: ["$totalCopies", "$availableCopies"] },
  });
  if (!book) throw new HttpError(409, "Book missing or has copies on loan");
  res.json({ ok: true });
}

async function isZip(file) {
  const h = await open(file);
  try {
    const { buffer } = await h.read(Buffer.alloc(2), 0, 2, 0);
    return buffer.toString() === "PK";
  } finally {
    await h.close();
  }
}
async function isImage(file) {
  const h = await open(file);
  try {
    const { buffer, bytesRead } = await h.read(Buffer.alloc(12), 0, 12, 0);
    const bytes = buffer.subarray(0, bytesRead);
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png =
      bytes.length >= 8 &&
      bytes
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const webp =
      bytes.length >= 12 &&
      bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      bytes.subarray(8, 12).toString("ascii") === "WEBP";
    return jpeg || png || webp;
  } finally {
    await h.close();
  }
}
export async function uploadFiles(req, res) {
  const cover = req.files?.cover?.[0],
    epub = req.files?.epub?.[0];
  const discard = () =>
    Promise.all(
      [cover, epub].filter(Boolean).map((f) => unlink(f.path).catch(() => {})),
    );
  try {
    if (!cover && !epub) throw new HttpError(400, "No file sent");
    if (cover && !(await isImage(cover.path)))
      throw new HttpError(400, "Not a valid cover image");
    if (epub && !(await isZip(epub.path)))
      throw new HttpError(400, "Not a valid EPUB");
    const set = {
      ...(cover && { coverPath: `/covers/${cover.filename}` }),
      ...(epub && { epubPath: epub.filename }),
    };
    const old = await Book.findByIdAndUpdate(req.params.id, set).select(
      "+epubPath",
    );
    if (!old) throw new HttpError(404, "Book not found");
    if (cover && old.coverPath)
      await unlink(
        path.join("storage/covers", path.basename(old.coverPath)),
      ).catch(() => {});
    if (epub && old.epubPath)
      await unlink(path.join("storage/ebooks", old.epubPath)).catch(() => {});
    res.json({ ok: true });
  } catch (err) {
    await discard();
    throw err;
  }
}
export async function wishlist(req, res) {
  if (!(await Book.exists({ _id: req.params.id })))
    throw new HttpError(404, "Book not found");
  const op = req.method === "DELETE" ? "$pull" : "$addToSet";
  await User.updateOne(
    { _id: req.user._id },
    { [op]: { wishlist: req.params.id } },
  );
  res.json({ ok: true });
}
