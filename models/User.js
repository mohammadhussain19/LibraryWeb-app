import mongoose from "mongoose";
const { Schema } = mongoose;
const bookRef = { type: Schema.Types.ObjectId, ref: "Book" };
export default mongoose.model(
  "User",
  new Schema(
    {
      name: { type: String, required: true },
      email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
      },
      passwordHash: { type: String, select: false },
      googleId: { type: String, unique: true, sparse: true },
      tokenVersion: { type: Number, default: 0 },
      role: { type: String, enum: ["user", "admin"], default: "user" },
      wishlist: [bookRef],
      purchasedBooks: [bookRef],
      readingProgress: [
        { book: bookRef, locationCfi: String, updatedAt: Date },
      ],
    },
    { timestamps: true },
  ),
);
