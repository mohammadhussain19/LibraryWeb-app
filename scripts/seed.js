import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { connectDB } from "../config/db.js";
import User from "../models/User.js";
import Book from "../models/Book.js";

await connectDB();
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
await User.updateOne(
  { email: ADMIN_EMAIL.toLowerCase() },
  {
    $setOnInsert: {
      name: "Admin",
      role: "admin",
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
    },
  },
  { upsert: true },
);
for (const [title, author, copies] of [
  ["Pride and Prejudice", "Jane Austen", 3],
  ["Dracula", "Bram Stoker", 1],
]) {
  await Book.updateOne(
    { title },
    {
      $setOnInsert: {
        author,
        category: "Classics",
        priceCents: 599,
        borrowFeeCents: 99,
        totalCopies: copies,
        availableCopies: copies,
      },
    },
    { upsert: true },
  );
}
console.log("Seeded");
await mongoose.disconnect();
