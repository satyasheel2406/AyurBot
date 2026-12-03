export {};
declare global {
  namespace Express {
    interface Request { rawBody?: Buffer; user?: { id: string; role: "admin" | "staff"; email: string } }
  }
}
