"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const NAV = [["/", "Dashboard"], ["/orders", "Orders"], ["/payments", "Payments"], ["/books", "Books"], ["/customers", "Customers"], ["/settings", "Settings"]];
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(); const [user, setUser] = useState<any>(null);
  useEffect(() => { api("/auth/me").then((j) => setUser(j.data)).catch(() => {}); }, []);
  if (!user) return <p className="p-6 text-gray-500">Loading…</p>;
  const logout = async () => { await api("/auth/logout", { method: "POST" }); window.location.href = "/login"; };
  return (
    <div className="min-h-screen md:flex">
      <nav className="flex gap-1 overflow-x-auto border-b bg-white p-2 md:w-52 md:flex-col md:border-b-0 md:border-r md:p-4">
        <div className="hidden pb-3 font-bold md:block">🌿 Book Store Admin</div>
        {NAV.map(([href, label]) => <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm ${(href === "/" ? path === "/" : path.startsWith(href)) ? "bg-brand-50 font-semibold text-brand-700" : "hover:bg-gray-100"}`}>{label}</Link>)}
        <div className="ml-auto text-xs text-gray-500 md:ml-0 md:mt-auto"><div className="hidden md:block">{user.email} ({user.role})</div><button onClick={logout} className="underline">Log out</button></div>
      </nav>
      <main className="flex-1 space-y-4 p-4 md:p-6">{children}</main>
    </div>
  );
}
