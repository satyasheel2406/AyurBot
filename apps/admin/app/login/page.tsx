"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Btn, Card, Err, Input } from "@/components/ui";

export default function Login() {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try { await api("/auth/login", { method: "POST", body: { email, password } }); window.location.href = "/"; } catch (x: any) { setErr(x.message); setBusy(false); }
  }
  return (
    <main className="mx-auto mt-24 max-w-sm p-4"><Card title="🌿 Admin login">
      <form onSubmit={submit} className="space-y-3"><Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /><Err msg={err} />
        <Btn tone="primary" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Btn></form></Card></main>
  );
}
