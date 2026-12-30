import mongoose from "mongoose";
const count = { type: Number, required: true, min: 0 };
export default mongoose.model(
  "Book",
  new mongoose.Schema(
    {
      title: { type: String, required: true },
      author: { type: String, required: true },
      category: { type: String, default: "General" },
      synopsis: { type: String, default: "" },
      priceCents: count,
      borrowFeeCents: count,
      totalCopies: count,
      availableCopies: count,
      coverPath: String,
      epubPath: { type: String, select: false },
    },
    { timestamps: true },
  ),
);
