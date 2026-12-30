import rateLimit from "express-rate-limit";
const limit = (max) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
  });
export const apiLimiter = limit(500);
export const authLimiter = limit(30);
