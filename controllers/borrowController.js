import mongoose from "mongoose";
import Book from "../models/Book.js";
import Borrow from "../models/Borrow.js";
import Transaction from "../models/Transaction.js";
import { stripe } from "./checkoutController.js";
import { HttpError } from "../middleware/errorMiddleware.js";

async function inTransaction(work) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } finally {
    await session.endSession();
  }
}
// Only the request that flips "active" restores the copy, so it never double-increments
const close = (filter, status) =>
  inTransaction(async (session) => {
    const borrow = await Borrow.findOneAndUpdate(
      { ...filter, status: "active" },
      { status, returnedAt: new Date() },
      { new: true, session },
    );
    if (borrow)
      await Book.updateOne(
        { _id: borrow.book },
        { $inc: { availableCopies: 1 } },
        { session },
      );
    return borrow;
  });
export async function sweepExpired() {
  const due = await Borrow.find({
    status: "active",
    dueDate: { $lte: new Date() },
  }).select("_id");
  for (const { _id } of due) await close({ _id }, "expired");
}
export async function borrow(req, res) {
  await sweepExpired();
  const held = await Borrow.findOne({
    user: req.user._id,
    book: req.params.bookId,
    status: "active",
    awaitingPayment: true,
  });
  if (held?.checkoutUrl) return res.json({ url: held.checkoutUrl });
  let book;
  // The copy is reserved before payment, so nobody pays for a copy that is gone
  const record = await inTransaction(async (session) => {
    book = await Book.findOneAndUpdate(
      {
        _id: req.params.bookId,
        availableCopies: { $gt: 0 },
        epubPath: { $exists: true },
      },
      { $inc: { availableCopies: -1 } },
      { session },
    );
    if (!book) throw new HttpError(409, "No copy or ebook file available");
    const paid = book.borrowFeeCents > 0;
    if (paid) stripe();
    const [created] = await Borrow.create(
      [
        {
          user: req.user._id,
          book: book._id,
          awaitingPayment: paid,
          dueDate: new Date(Date.now() + (paid ? 40 * 60e3 : 14 * 864e5)),
        },
      ],
      { session },
    );
    return created;
  });
  if (!record.awaitingPayment) return res.status(201).json({ borrow: record });
  try {
    const checkout = await stripe().checkout.sessions.create({
      mode: "payment",
      customer_email: req.user.email,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: book.borrowFeeCents,
            product_data: { name: `14-day loan: ${book.title}` },
          },
        },
      ],
      success_url: `${process.env.CLIENT_URL}/dashboard.html?paid=1`,
      cancel_url: `${process.env.CLIENT_URL}/dashboard.html`,
    });
    await Transaction.create({
      user: req.user._id,
      books: [book._id],
      amountCents: book.borrowFeeCents,
      stripeSessionId: checkout.id,
      kind: "borrow",
      borrow: record._id,
    });
    await Borrow.updateOne(
      { _id: record._id },
      { stripeSessionId: checkout.id, checkoutUrl: checkout.url },
    );
    res.status(201).json({ url: checkout.url });
  } catch (err) {
    await close({ _id: record._id }, "expired");
    throw err;
  }
}
export async function giveBack(req, res) {
  const record = await close(
    { _id: req.params.id, user: req.user._id },
    "returned",
  );
  if (!record) throw new HttpError(404, "No active borrow found");
  if (record.awaitingPayment && record.stripeSessionId)
    await stripe()
      .checkout.sessions.expire(record.stripeSessionId)
      .catch(() => {});
  res.json({ borrow: record });
}
export async function mine(req, res) {
  await sweepExpired();
  res.json({
    borrows: await Borrow.find({ user: req.user._id })
      .populate("book")
      .sort("-createdAt"),
  });
}
export async function all(req, res) {
  await sweepExpired();
  res.json({
    borrows: await Borrow.find()
      .populate("user", "name email")
      .populate("book", "title")
      .sort("-createdAt")
      .limit(200),
  });
}
