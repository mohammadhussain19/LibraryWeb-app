// Load environment variables before any module reads process.env.
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import bookRoutes from "./routes/bookRoutes.js";
import borrowRoutes from "./routes/borrowRoutes.js";
import checkoutRoutes from "./routes/checkoutRoutes.js";
import readerRoutes from "./routes/readerRoutes.js";
import webhookRoutes from "./routes/webhookRoutes.js";
import { sweepExpired } from "./controllers/borrowController.js";
import { apiLimiter } from "./middleware/rateLimitMiddleware.js";
import { notFound, errorHandler } from "./middleware/errorMiddleware.js";

// Authentication cannot safely start without a signing secret.
if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required");
const app = express();

// Allow ePub.js to render chapters in blob and srcdoc frames.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "frame-src": ["'self'", "blob:"],
        "img-src": ["'self'", "data:", "blob:"],
        "style-src": ["'self'", "'unsafe-inline'", "blob:"],
        "font-src": ["'self'", "data:", "blob:"],
        "connect-src": ["'self'", "blob:"],
        "upgrade-insecure-requests":
          process.env.COOKIE_SECURE === "false" ? null : [],
      },
    },
  }),
);
app.use(
  cors({
    // Credentials are required because authentication uses an HTTP-only cookie.
    origin: (process.env.CORS_ORIGINS || "").split(","),
    credentials: true,
  }),
);

// Stripe requires the original raw request body, so webhooks must run before JSON parsing.
app.use("/api/webhooks", webhookRoutes);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// Apply the shared API rate limit before mounting all API routes.
app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/books", bookRoutes);
app.use("/api/borrows", borrowRoutes);
app.use("/api/checkout", checkoutRoutes);
app.use("/api/reader", readerRoutes);

// Serve uploaded covers and the local ePub.js libraries.
app.use("/covers", express.static("storage/covers"));
app.use("/vendor/epubjs", express.static("node_modules/epubjs/dist"));
app.use("/vendor/jszip", express.static("node_modules/jszip/dist"));
app.use(express.static("public"));

// Return a JSON 404 for unknown routes and handle errors consistently.
app.use(notFound);
app.use(errorHandler);

// Connect to MongoDB before accepting requests.
await connectDB();

// Release expired borrow reservations in the background.
setInterval(() => sweepExpired().catch(console.error), 60_000);
app.listen(process.env.PORT || 4000, () =>
  console.log(`http://localhost:${process.env.PORT || 4000}`),
);
