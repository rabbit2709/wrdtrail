import { getStore } from "@netlify/blobs";

const SECS = ["v", "gr", "ph", "iv"];
const J = (o, s = 200) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);
const pub = (r) => ({ name: r.name, v: r.v | 0, gr: r.gr | 0, ph: r.ph | 0, iv: r.iv | 0 });

export default async (req) => {
  const store = getStore("board");

  if (req.method === "GET") {
    const me = new URL(req.url).searchParams.get("id") || "";
    const { blobs } = await store.list({ prefix: "u/" });
    const recs = await Promise.all(
      blobs.slice(0, 500).map((b) =>
        store.get(b.key, { type: "json" }).then((r) => ({ key: b.key, r })).catch(() => null)
      )
    );
    const rows = [];
    let mine = null;
    for (const x of recs) {
      if (!x || !x.r) continue;
      if (x.key === "u/" + me) { mine = pub(x.r); continue; }
      rows.push(pub(x.r));
    }
    rows.sort((a, b) => b.v + b.gr + b.ph + b.iv - (a.v + a.gr + a.ph + a.iv));
    return J({ rows: rows.slice(0, 300), me: mine });
  }

  if (req.method === "POST") {
    let b;
    try { b = await req.json(); } catch { return J({ error: "bad json" }, 400); }
    const id = String(b.id || "");
    if (!/^[a-z0-9]{16,40}$/.test(id)) return J({ error: "bad id" }, 400);
    const name = clean(b.name);
    if (!name) return J({ error: "bad name" }, 400);

    const key = "u/" + id;
    const old = await store.get(key, { type: "json" });
    const now = Date.now();
    // chống gian lận nhẹ: mỗi người có "quỹ điểm" tối đa 400, hồi 5 điểm/giây
    let bal = old ? Math.min(400, (old.bal ?? 400) + Math.max(0, (now - old.t) / 1000) * 5) : 400;
    const rec = { name, t: now };
    for (const k of SECS) {
      let n = Math.floor(Number(b[k]));
      if (!Number.isFinite(n) || n < 0) n = 0;
      if (old) {
        const o = old[k] | 0;
        const add = Math.max(0, Math.min(n - o, Math.floor(bal)));
        bal -= add;
        n = o + add;
      } else {
        n = Math.min(n, 20000); // điểm có sẵn khi lần đầu lên bảng
      }
      rec[k] = n;
    }
    rec.bal = bal;
    await store.setJSON(key, rec);
    return J({ ok: true });
  }

  return J({ error: "method" }, 405);
};

export const config = { path: "/api/board" };
