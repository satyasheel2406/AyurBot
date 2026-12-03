import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017/ayurvedic-books"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  ADMIN_ORIGIN: z.string().default("http://localhost:3000"),
  COOKIE_DOMAIN: z.string().optional(),
  PUBLIC_API_URL: z.string().default("http://localhost:4000"),
  UPLOAD_DIR: z.string().default("./uploads"),
  PRIVATE_UPLOAD_DIR: z.string().default("./private-uploads"),
  SESSION_MINUTES: z.coerce.number().default(30),
  WA_ACCESS_TOKEN: z.string().optional(),
  WA_PHONE_NUMBER_ID: z.string().optional(),
  WA_VERIFY_TOKEN: z.string().optional(),
  WA_APP_SECRET: z.string().optional(),
  WA_API_VERSION: z.string().default("v21.0"),
  WA_UPDATE_TEMPLATE: z.string().optional(),
  WA_TEMPLATE_LANG: z.string().default("en"),
  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
});

// Treat empty strings (e.g. "WA_ACCESS_TOKEN=") as unset.
const env = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
export const config = schema.parse(env);
