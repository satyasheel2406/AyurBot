import bcrypt from "bcryptjs";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { Admin } from "../models";
import { COOKIE, cookieOptions, requireAuth, requireRole, signToken } from "../middleware/auth";
import { AppError, asyncH, ok, validate } from "../utils/http";

export const authRouter = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, skip: () => process.env.NODE_ENV === "test" });
const DUMMY = bcrypt.hashSync("dummy-password", 10); // constant-ish timing for unknown emails

authRouter.post("/login", limiter, asyncH(async (req, res) => {
  const { email, password } = validate(z.object({ email: z.string().email(), password: z.string().min(1).max(200) }), req.body);
  const a = await Admin.findOne({ email: email.toLowerCase() });
  const good = await bcrypt.compare(password, a?.passwordHash ?? DUMMY);
  if (!a || !good) throw new AppError(401, "BAD_CREDENTIALS", "Invalid email or password");
  const user = { id: String(a._id), email: a.email, role: a.role };
  res.cookie(COOKIE, signToken(user), cookieOptions());
  ok(res, user);
}));
authRouter.post("/logout", (_req, res) => { res.clearCookie(COOKIE, { ...cookieOptions(), maxAge: undefined }); ok(res, { loggedOut: true }); });
authRouter.get("/me", requireAuth, (req, res) => ok(res, req.user));
authRouter.post("/users", requireAuth, requireRole("admin"), asyncH(async (req, res) => {
  const b = validate(z.object({ email: z.string().email(), password: z.string().min(10).max(200), role: z.enum(["admin", "staff"]).default("staff") }), req.body);
  const a = await Admin.create({ email: b.email, role: b.role, passwordHash: await bcrypt.hash(b.password, 12) });
  ok(res, { id: a._id, email: a.email, role: a.role }, undefined, 201);
}));
