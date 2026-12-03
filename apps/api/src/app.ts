import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { config } from "./config";
import { errorHandler } from "./utils/http";
import { publicDir } from "./utils/upload";
import { openapi } from "./openapi";
import { authRouter } from "./routes/auth";
import { booksRouter, packagesRouter } from "./routes/catalog";
import { cartsRouter, customersRouter } from "./routes/people";
import { ordersRouter } from "./routes/orders";
import { paymentsRouter } from "./routes/payments";
import { dashboardRouter, settingsRouter } from "./routes/admin";
import { webhookRouter } from "./whatsapp/webhook";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(express.json({ limit: "1mb", verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
  app.use(cookieParser());
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.use("/webhooks/whatsapp", webhookRouter); // no CORS: called by Meta servers only
  app.use("/uploads", express.static(publicDir("."), { index: false, dotfiles: "deny" })); // covers + QR only (public by design)
  app.use("/api", cors({ origin: config.ADMIN_ORIGIN, credentials: true }),
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false, skip: () => config.NODE_ENV === "test" }));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openapi as any));
  app.use("/api/auth", authRouter);
  app.use("/api/books", booksRouter);
  app.use("/api/packages", packagesRouter);
  app.use("/api/customers", customersRouter);
  app.use("/api/carts", cartsRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/settings", settingsRouter);
  app.use((_req, res) => res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Route not found" } }));
  app.use(errorHandler);
  return app;
}
