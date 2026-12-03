"use client";
import { useCallback, useEffect, useState } from "react";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
export const ORDER_STATUSES = ["Pending Availability Confirmation", "Awaiting Customer Confirmation", "Awaiting Payment", "Payment Verification Pending", "Payment Verified", "Processing", "Dispatched", "Delivered", "Cancelled", "Refunded"];
export const money = (n: number) => `₹${Number(n ?? 0).toLocaleString("en-IN")}`;
export const dt = (d?: string) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");

export async function api(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}) {
  const res = await fetch(`${API_URL}/api${path}`, {
    method: init.method ?? "GET", credentials: "include",
    headers: init.body ? { "Content-Type": "application/json" } : undefined,
    body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/auth/login")) { window.location.href = "/login"; throw new Error("Please log in"); }
  if (!res.ok) throw new Error(json?.error?.message ?? `Request failed (${res.status})`);
  return json;
}
export function useApi<T = any>(path: string) {
  const [data, setData] = useState<T | null>(null); const [meta, setMeta] = useState<any>(null);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try { const j = await api(path); setData(j.data); setMeta(j.meta); setError(""); } catch (e: any) { setError(e.message); }
    setLoading(false);
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, meta, error, loading, reload: load };
}
