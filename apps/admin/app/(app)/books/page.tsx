"use client";
import { useState } from "react";
import { API_URL, api, money, useApi } from "@/lib/api";
import { Btn, Card, Err, Input, Table } from "@/components/ui";

const EMPTY = { title: "", author: "", subject: "", year: 1, edition: "", description: "", price: 0, availability: "on_request", stockQuantity: 0, active: true };
export default function Books() {
  const [year, setYear] = useState(""); const [search, setSearch] = useState("");
  const { data, error, reload } = useApi<any[]>(`/books?year=${year}&search=${encodeURIComponent(search)}&limit=100`);
  const { data: pkgs, reload: reloadPkgs } = useApi<any[]>("/packages");
  const [form, setForm] = useState<any>(null); const [cover, setCover] = useState<File | null>(null); const [err, setErr] = useState("");
  const [pkg, setPkg] = useState({ title: "", year: "1", discountAmount: "0", books: [] as string[] });

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    try {
      const { _id, coverImage, createdAt, updatedAt, __v, ...body } = form;
      const j = await api(_id ? `/books/${_id}` : "/books", { method: _id ? "PUT" : "POST", body });
      if (cover) { const fd = new FormData(); fd.append("cover", cover); await api(`/books/${j.data._id}/cover`, { method: "POST", form: fd }); }
      setForm(null); setCover(null); reload();
    } catch (x: any) { setErr(x.message); }
  }
  async function del(b: any) { if (confirm(`Delete "${b.title}"? Past orders keep their own copy of the details.`)) { await api(`/books/${b._id}`, { method: "DELETE" }); reload(); } }
  async function addPkg() {
    setErr(""); try { await api("/packages", { method: "POST", body: { title: pkg.title, year: Number(pkg.year), discountAmount: Number(pkg.discountAmount), books: pkg.books } }); setPkg({ ...pkg, title: "", books: [] }); reloadPkgs(); } catch (x: any) { setErr(x.message); }
  }
  const f = (k: string) => ({ value: form?.[k] ?? "", onChange: (e: any) => setForm({ ...form, [k]: e.target.value }) });

  return (<>
    <div className="flex items-center justify-between"><h1 className="text-xl font-bold">Books</h1><Btn tone="primary" onClick={() => setForm({ ...EMPTY })}>+ Add book</Btn></div>
    <Err msg={error || err} />
    {form && <Card title={form._id ? "Edit book" : "New book"}><form onSubmit={save} className="grid gap-3 md:grid-cols-3">
      <Input label="Title" required {...f("title")} /><Input label="Author" required {...f("author")} /><Input label="Subject" required {...f("subject")} />
      <label className="text-sm"><span className="mb-1 block text-gray-600">BAMS year</span><select className="w-full rounded-lg border px-3 py-1.5" {...f("year")}>{[1, 2, 3].map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
      <Input label="Edition" {...f("edition")} /><Input label="Price (₹)" type="number" min={0} required {...f("price")} />
      <label className="text-sm"><span className="mb-1 block text-gray-600">Availability</span><select className="w-full rounded-lg border px-3 py-1.5" {...f("availability")}><option value="in_stock">In stock</option><option value="on_request">On request (arranged from supplier)</option><option value="unavailable">Unavailable</option></select></label>
      <Input label="Stock quantity" type="number" min={0} {...f("stockQuantity")} />
      <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={!!form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Listed on WhatsApp</label>
      <label className="text-sm md:col-span-3"><span className="mb-1 block text-gray-600">Description</span><textarea className="w-full rounded-lg border px-3 py-1.5" rows={3} {...f("description")} /></label>
      <label className="text-sm"><span className="mb-1 block text-gray-600">Cover image (PNG/JPEG/WebP, ≤5 MB)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setCover(e.target.files?.[0] ?? null)} /></label>
      <div className="flex gap-2 md:col-span-3"><Btn tone="primary">Save</Btn><Btn type="button" onClick={() => setForm(null)}>Cancel</Btn></div></form></Card>}
    <Card><div className="mb-3 grid gap-2 md:grid-cols-2"><Input placeholder="Search title, author, subject" value={search} onChange={(e) => setSearch(e.target.value)} />
      <select className="rounded-lg border px-3 py-1.5 text-sm" value={year} onChange={(e) => setYear(e.target.value)}><option value="">All years</option>{[1, 2, 3].map((y) => <option key={y} value={y}>Year {y}</option>)}</select></div>
      {data && !data.length && <p className="text-sm text-gray-500">No books yet. Add your first book above - nothing is pre-filled.</p>}
      <Table head={["", "Title", "Year", "Price", "Availability", "Listed", ""]}>
        {(data ?? []).map((b) => <tr key={b._id}><td className="px-2 py-2">{b.coverImage && <img src={`${API_URL}/uploads/${b.coverImage}`} alt="" className="h-10 w-8 rounded object-cover" />}</td>
          <td className="px-2">{b.title}<div className="text-xs text-gray-500">{b.author} · {b.subject}{b.edition ? ` · ${b.edition}` : ""}</div></td><td className="px-2">{b.year}</td><td className="px-2">{money(b.price)}</td><td className="px-2">{b.availability}</td><td className="px-2">{b.active ? "Yes" : "No"}</td>
          <td className="space-x-2 px-2"><button className="underline" onClick={() => setForm({ ...b })}>Edit</button><button className="text-red-700 underline" onClick={() => del(b)}>Delete</button></td></tr>)}
      </Table></Card>
    <Card title="Complete-year packages / combo discounts">
      <p className="mb-2 text-xs text-gray-500">The discount (₹ off per complete set) applies automatically when a cart contains every book in the package.</p>
      <ul className="mb-3 space-y-1 text-sm">{(pkgs ?? []).map((p) => <li key={p._id}><b>{p.title}</b> – {p.books.map((b: any) => b.title).join(", ")} – save {money(p.discountAmount)} <button className="ml-2 text-red-700 underline" onClick={async () => { await api(`/packages/${p._id}`, { method: "DELETE" }); reloadPkgs(); }}>remove</button></li>)}</ul>
      <div className="grid gap-2 md:grid-cols-3"><Input label="Package title" value={pkg.title} onChange={(e) => setPkg({ ...pkg, title: e.target.value })} /><Input label="Discount ₹ per set" type="number" value={pkg.discountAmount} onChange={(e) => setPkg({ ...pkg, discountAmount: e.target.value })} />
        <label className="text-sm"><span className="mb-1 block text-gray-600">Books (hold Ctrl/Cmd to multi-select)</span><select multiple className="h-28 w-full rounded-lg border" value={pkg.books} onChange={(e) => setPkg({ ...pkg, books: Array.from(e.target.selectedOptions).map((o: any) => o.value) })}>{(data ?? []).map((b) => <option key={b._id} value={b._id}>{b.title}</option>)}</select></label></div>
      <Btn className="mt-2" onClick={addPkg}>Create package</Btn></Card></>);
}
