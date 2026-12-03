"use client";
import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

export const Card = ({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) => (
  <section className="rounded-xl border bg-white p-4 shadow-sm">
    {(title || right) && <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{title}</h2>{right}</div>}{children}
  </section>
);
export const Btn = ({ tone = "default", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "default" | "primary" | "danger" }) => (
  <button {...p} className={`rounded-lg border px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${tone === "primary" ? "border-brand-600 bg-brand-600 text-white hover:bg-brand-700" : tone === "danger" ? "border-red-600 text-red-700 hover:bg-red-50" : "bg-white hover:bg-gray-50"} ${className}`} />
);
export const Input = ({ label, className = "", ...p }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) => (
  <label className="block text-sm">{label && <span className="mb-1 block text-gray-600">{label}</span>}<input {...p} className={`w-full rounded-lg border px-3 py-1.5 ${className}`} /></label>
);
const TONES: Record<string, string> = { Delivered: "bg-green-100 text-green-800", "Payment Verified": "bg-green-100 text-green-800", Cancelled: "bg-red-100 text-red-800", Refunded: "bg-gray-200 text-gray-700", "Payment Rejected": "bg-red-100 text-red-800", "Payment Verification Pending": "bg-amber-100 text-amber-800", "Pending Availability Confirmation": "bg-amber-100 text-amber-800" };
export const Badge = ({ s }: { s?: string }) => s ? <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONES[s] ?? "bg-blue-100 text-blue-800"}`}>{s}</span> : null;
export const Err = ({ msg }: { msg?: string }) => (msg ? <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{msg}</p> : null);
export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b text-gray-500"><tr>{head.map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y">{children}</tbody></table></div>
);
