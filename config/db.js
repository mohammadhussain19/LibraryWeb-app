import mongoose from "mongoose";
export async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  // Unique indexes must exist before traffic arrives
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}
