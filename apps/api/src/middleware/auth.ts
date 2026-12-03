import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { AppError } from "../utils/http";

export const COOKIE = "ayu_token";
export const cookieOptions = () => ({
  httpOnly: true, sameSite: "lax" as const, secure: config.NODE_ENV === "production",
  domain: config.COOKIE_DOMAIN, maxAge: 12 * 3600 * 1000, path: "/",
});
export const signToken = (u: { id: string; role: string; email: string }) => jwt.sign(u, config.JWT_SECRET, { expiresIn: "12h" });

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : undefined;
  const cookie = req.cookies?.[COOKIE] as string | undefined;
  const token = bearer ?? cookie;
  if (!token) return next(new AppError(401, "UNAUTHENTICATED", "Login required"));
  // CSRF defence for cookie auth: state-changing requests must come from the admin origin.
  if (!bearer && !["GET", "HEAD", "OPTIONS"].includes(req.method) && req.get("origin") !== config.ADMIN_ORIGIN)
    return next(new AppError(403, "BAD_ORIGIN", "Origin not allowed"));
  try {
    const p = jwt.verify(token, config.JWT_SECRET) as any;
    req.user = { id: p.id, role: p.role, email: p.email };
    next();
  } catch { next(new AppError(401, "UNAUTHENTICATED", "Session expired")); }
}
export const requireRole = (...roles: Array<"admin" | "staff">) => (req: Request, _res: Response, next: NextFunction) =>
  req.user && roles.includes(req.user.role) ? next() : next(new AppError(403, "FORBIDDEN", "You do not have permission for this action"));
