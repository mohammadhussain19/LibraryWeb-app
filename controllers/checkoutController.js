import Stripe from "stripe";
import { createHash } from "node:crypto";
import { z } from "zod";
import Book from "../models/Book.js";
import Transaction from "../models/Transaction.js";
import { HttpError } from "../middleware/errorMiddleware.js";

export const stripe = () => {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || key.endsWith("replace_me"))
    throw new HttpError(503, "Payments are not set up yet");
  return new Stripe(key);
};
const schema = z.object({
  bookIds: z
    .array(z.string().regex(/^[a-f\d]{24}$/))
    .min(1)
    .max(20),
});

export async function createSession(req, res) {
  const ids = [...new Set(schema.parse(req.body).bookIds)].sort();
  if (ids.some((id) => req.user.purchasedBooks.some((b) => b.equals(id))))
    throw new HttpError(409, "You already own one of these books");
  const books = await Book.find({
    _id: { $in: ids },
    epubPath: { $exists: true },
  }).sort("_id");
  if (books.length !== ids.length) throw new HttpError(404, "Book not found");
  const amountCents = books.reduce((sum, b) => sum + b.priceCents, 0);
  // Repeat clicks get the same Checkout session instead of a second charge
  const history = await Transaction.countDocuments({
    user: req.user._id,
    status: { $ne: "pending" },
  });
  const idempotencyKey = createHash("sha256")
    .update(JSON.stringify([req.user.id, ids, amountCents, history]))
    .digest("hex");
  const session = await stripe().checkout.sessions.create(
    {
      mode: "payment",
      customer_email: req.user.email,
      line_items: books.map((b) => ({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: b.priceCents,
          product_data: { name: b.title },
        },
      })),
      success_url: `${process.env.CLIENT_URL}/dashboard.html?paid=1`,
      cancel_url: `${process.env.CLIENT_URL}/index.html`,
    },
    { idempotencyKey },
  );
  await Transaction.updateOne(
    { stripeSessionId: session.id },
    { $setOnInsert: { user: req.user._id, books: ids, amountCents } },
    { upsert: true },
  );
  res.json({ url: session.url });
}
