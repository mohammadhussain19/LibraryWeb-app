import mongoose from "mongoose";
import Transaction from "../models/Transaction.js";
import User from "../models/User.js";
import Borrow from "../models/Borrow.js";
import Book from "../models/Book.js";
import { stripe } from "./checkoutController.js";

// Records the event and status change once, then rebuilds ownership from paid transactions
async function apply(stripeSessionId, eventId, from, status) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const tx = await Transaction.findOneAndUpdate(
        {
          stripeSessionId,
          status: { $in: from },
          stripeEventIds: { $ne: eventId },
        },
        { $set: { status }, $push: { stripeEventIds: eventId } },
        { new: true, session },
      );
      if (!tx) return;
      if (tx.kind !== "borrow") {
        const owned = await Transaction.distinct("books", {
          user: tx.user,
          status: "paid",
          kind: { $ne: "borrow" },
        }).session(session);
        await User.updateOne(
          { _id: tx.user },
          { purchasedBooks: owned },
          { session },
        );
      } else if (status === "paid") {
        await Borrow.updateOne(
          { _id: tx.borrow, status: "active", awaitingPayment: true },
          {
            awaitingPayment: false,
            dueDate: new Date(Date.now() + 14 * 864e5),
          },
          { session },
        );
      } else {
        const loan = await Borrow.findOneAndUpdate(
          { _id: tx.borrow, status: "active" },
          { status: "returned", returnedAt: new Date() },
          { session },
        );
        if (loan)
          await Book.updateOne(
            { _id: loan.book },
            { $inc: { availableCopies: 1 } },
            { session },
          );
      }
      console.log(`Transaction ${tx.id}: ${status}`);
    });
  } finally {
    await session.endSession();
  }
}
async function sessionFor(paymentIntent) {
  const { data } = await stripe().checkout.sessions.list({
    payment_intent: paymentIntent,
    limit: 1,
  });
  return data[0]?.id;
}
export async function stripeWebhook(req, res) {
  let event;
  try {
    event = stripe().webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return res.status(400).json({ error: "Bad signature" });
  }
  const obj = event.data.object;
  let change;
  if (
    [
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
    ].includes(event.type) &&
    obj.payment_status === "paid"
  ) {
    change = [obj.id, ["pending"], "paid"];
  } else if (event.type === "charge.refunded" && obj.refunded) {
    // full refunds only
    change = [
      await sessionFor(obj.payment_intent),
      ["pending", "paid", "disputed"],
      "refunded",
    ];
  } else if (event.type === "charge.dispute.created") {
    change = [
      await sessionFor(obj.payment_intent),
      ["pending", "paid"],
      "disputed",
    ];
  } else if (event.type === "charge.dispute.closed" && obj.status === "won") {
    change = [await sessionFor(obj.payment_intent), ["disputed"], "paid"];
  }
  if (change?.[0]) await apply(change[0], event.id, change[1], change[2]);
  // Paid after the reservation was cancelled or expired: give the money back
  if (
    change?.[2] === "paid" &&
    obj.payment_status === "paid" &&
    (await Borrow.exists({
      stripeSessionId: obj.id,
      awaitingPayment: true,
      status: { $ne: "active" },
    }))
  ) {
    await stripe().refunds.create(
      { payment_intent: obj.payment_intent },
      { idempotencyKey: `late-${obj.id}` },
    );
  }
  res.json({ received: true });
}
