import mongoose from "mongoose";
const { Schema } = mongoose;
export default mongoose.model(
  "Transaction",
  new Schema(
    {
      user: { type: Schema.Types.ObjectId, ref: "User", required: true },
      books: [{ type: Schema.Types.ObjectId, ref: "Book" }],
      amountCents: { type: Number, required: true, min: 0 },
      stripeSessionId: { type: String, unique: true, sparse: true },
      stripeEventIds: [String],
      kind: { type: String, enum: ["purchase", "borrow"], default: "purchase" },
      borrow: { type: Schema.Types.ObjectId, ref: "Borrow" },
      status: {
        type: String,
        enum: ["pending", "paid", "refunded", "disputed"],
        default: "pending",
      },
    },
    { timestamps: true },
  ),
);
