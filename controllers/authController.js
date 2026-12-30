import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import User from "../models/User.js";
import { HttpError } from "../middleware/errorMiddleware.js";

const email = z.string().email().toLowerCase();
const password = z.string().min(8).max(72);
const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email,
  password,
});
const loginSchema = z.object({ email, password });
const changeSchema = z.object({
  currentPassword: z.string().max(72).optional(),
  newPassword: password,
});
const cookie = () => ({
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.COOKIE_SECURE !== "false",
});
const view = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

function setSession(res, user) {
  const token = jwt.sign(
    { sub: user.id, ver: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );
  res.cookie("token", token, { ...cookie(), maxAge: 7 * 864e5 });
}
const signIn = (res, user, status = 200) => {
  setSession(res, user);
  res.status(status).json({ user: view(user) });
};

export async function register(req, res) {
  const { password: pw, ...data } = registerSchema.parse(req.body);
  signIn(
    res,
    await User.create({ ...data, passwordHash: await bcrypt.hash(pw, 12) }),
    201,
  );
}
export async function login(req, res) {
  const data = loginSchema.parse(req.body);
  const user = await User.findOne({ email: data.email }).select(
    "+passwordHash",
  );
  if (
    !user?.passwordHash ||
    !(await bcrypt.compare(data.password, user.passwordHash))
  )
    throw new HttpError(401, "Wrong email or password");
  signIn(res, user);
}
export async function account(req, res) {
  const user = await User.findById(req.user._id).select("+passwordHash");
  res.json({ user: view(user), hasPassword: Boolean(user.passwordHash) });
}
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = changeSchema.parse(req.body);
  const user = await User.findById(req.user._id).select("+passwordHash");
  // 400, not 401: a typo must not look like an expired session
  if (
    user.passwordHash &&
    !(await bcrypt.compare(currentPassword || "", user.passwordHash))
  )
    throw new HttpError(400, "Current password is wrong");
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.tokenVersion += 1; // signs out every other device
  await user.save();
  signIn(res, user);
}

const redirectUri = () => `${process.env.CLIENT_URL}/api/auth/google/callback`;
export function googleStart(req, res) {
  if (!process.env.GOOGLE_CLIENT_ID)
    return res.redirect("/login.html?error=google_off");
  const state = randomBytes(24).toString("hex");
  res.cookie("oauth_state", state, { ...cookie(), maxAge: 10 * 60e3 });
  res.redirect(
    "https://accounts.google.com/o/oauth2/v2/auth?" +
      new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        redirect_uri: redirectUri(),
        response_type: "code",
        scope: "openid email profile",
        state,
        prompt: "select_account",
      }),
  );
}
export async function googleCallback(req, res) {
  const failed = () => res.redirect("/login.html?error=google");
  const { code, state } = req.query;
  res.clearCookie("oauth_state", cookie());
  if (!code || !state || state !== req.cookies.oauth_state) return failed();
  try {
    const reply = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri(),
        grant_type: "authorization_code",
      }),
    });
    const { id_token } = await reply.json();
    // Received directly from Google over TLS, so the claims are checked without a signature step
    const p = jwt.decode(id_token);
    if (
      !p ||
      p.aud !== process.env.GOOGLE_CLIENT_ID ||
      !p.iss.endsWith("accounts.google.com") ||
      !p.email_verified
    )
      return failed();
    let user = await User.findOne({ googleId: p.sub });
    if (!user) {
      user = await User.findOne({ email: p.email.toLowerCase() }).select(
        "+passwordHash",
      );
      if (user?.role === "admin" || user?.googleId) return failed();
      if (user) {
        // The email was never verified here, so drop the old password and sessions
        user.passwordHash = undefined;
        user.tokenVersion += 1;
        user.googleId = p.sub;
        await user.save();
      } else {
        user = await User.create({
          name: p.name || p.email,
          email: p.email,
          googleId: p.sub,
        });
      }
    }
    setSession(res, user);
    res.redirect("/");
  } catch (err) {
    console.error("Google sign-in failed:", err.message);
    failed();
  }
}
export const logout = (req, res) =>
  res.clearCookie("token", cookie()).json({ ok: true });
export const me = (req, res) => res.json({ user: view(req.user) });
export const resetStub = (req, res) =>
  res
    .status(202)
    .json({ message: "Password reset by email is not implemented yet" });
export const users = async (req, res) =>
  res.json({
    users: (await User.find().sort("-createdAt").limit(200)).map(view),
  });
export async function library(req, res) {
  await req.user.populate([
    "purchasedBooks",
    "wishlist",
    "readingProgress.book",
  ]);
  const {
    purchasedBooks: owned,
    wishlist,
    readingProgress: progress,
  } = req.user;
  res.json({ owned, wishlist, progress });
}
