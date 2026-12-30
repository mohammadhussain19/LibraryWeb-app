import mongoose from "mongoose";
const { Schema } = mongoose;
const schema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    book: { type: Schema.Types.ObjectId, ref: "Book", required: true },
    dueDate: { type: Date, required: true },
    returnedAt: Date,
    awaitingPayment: { type: Boolean, default: false },
    stripeSessionId: String,
    checkoutUrl: String,
    status: {
      type: String,
      enum: ["active", "returned", "expired"],
      default: "active",
    },
  },
  { timestamps: true },
);
// One active borrow per user per book, enforced by the database
schema.index(
  { user: 1, book: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
export default mongoose.model("Borrow", schema);
