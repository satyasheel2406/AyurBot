import { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { logger } from "./logger";

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
export const ok = (res: Response, data: unknown, meta?: unknown, status = 200) => res.status(status).json({ ok: true, data, meta });
export const asyncH = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };
export function parsePage(q: any) {
  const page = Math.max(1, parseInt(q.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(q.limit) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
export function validate<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid request", r.error.flatten());
  return r.data;
}
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) return res.status(err.status).json({ ok: false, error: { code: err.code, message: err.message, details: err.details } });
  if (err?.name === "CastError") return res.status(400).json({ ok: false, error: { code: "BAD_ID", message: "Invalid identifier" } });
  if (err?.name === "ValidationError") return res.status(400).json({ ok: false, error: { code: "VALIDATION_ERROR", message: err.message } });
  if (err?.code === 11000) return res.status(409).json({ ok: false, error: { code: "DUPLICATE", message: "Duplicate value" } });
  if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ ok: false, error: { code: "FILE_TOO_LARGE", message: "File too large (max 5 MB)" } });
  logger.error({ err }, "unhandled error");
  res.status(500).json({ ok: false, error: { code: "INTERNAL", message: "Something went wrong" } });
}
