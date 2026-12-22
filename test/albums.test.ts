import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDrop } from "../src/node/app";
import { MemoryRateLimit } from "../src/node/bindings";
import { sha256Hex } from "../src/util";

const MASTER = "master-token-for-tests-0123456789";
const TOKEN = `drop_${"b".repeat(40)}`;
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
type Up = { id: string; url: string; delete: string };

describe("albums", () => {
  let drop: Awaited<ReturnType<typeof startDrop>>;
  let dir: string;
  const realFetch = globalThis.fetch;
  const auth = (t = MASTER) => ({ authorization: `Bearer ${t}` });
  const upload = async (name: string, headers: Record<string, string> = auth(), path = "/api/upload") => {
    const f = new FormData();
    f.append("file", new Blob([PNG]), name);
    return (await (await realFetch(drop.url + path, { method: "POST", headers, body: f })).json()) as Up;
  };
  const album = (items: unknown, headers: Record<string, string> = auth(), path = "/api/albums") =>
    realFetch(drop.url + path, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ items }) });
  const set = (id: string, sql: string) => drop.env.DB.prepare(`UPDATE items SET ${sql} WHERE id = ?`).bind(id).run();

  beforeAll(async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const u = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (u.startsWith("https://challenges.cloudflare.com/")) return new Response(JSON.stringify({ success: true, action: "public-upload", hostname: "127.0.0.1" }));
      return realFetch(input, init);
    });
    dir = mkdtempSync(join(tmpdir(), "drop-albums-"));
    drop = await startDrop({
      dataDir: dir, migrationsDir: join(__dirname, "..", "migrations"), port: 0, host: "127.0.0.1", cron: false,
      vars: { API_TOKEN: MASTER, TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET: "secret", PUBLIC_UPLOADS: "on", PUBLIC_DAILY_UPLOADS: "5" },
    });
    (drop.env as unknown as Record<string, unknown>).PUB_RL = new MemoryRateLimit(1000, 60);
    await drop.env.DB.prepare("INSERT INTO api_tokens (id, label, prefix, hash, created_at) VALUES ('t1', 'test', 'drop_bbbb', ?, unixepoch())").bind(await sha256Hex(TOKEN)).run();
  });
  afterAll(async () => { await drop.close(); rmSync(dir, { recursive: true, force: true }); vi.restoreAllMocks(); });

  it("shows four pictures under one link and drops held, expired, deleted and replaced ones", async () => {
    const up: Up[] = [];
    for (const n of ["one.png", "two.png", "three.png", "four.png"]) up.push(await upload(n));
    await drop.queue.idle();
    const [a, b, c, d] = up;
    const r = await album([d, a, b, c].map((x) => x.id));
    expect(r.status).toBe(201);
    const j = await r.json() as Up;
    expect(j.url).toMatch(/\/a\/[A-Za-z0-9]{12}$/);
    const page = async () => { const p = await realFetch(j.url); return { status: p.status, cache: p.headers.get("cache-control"), html: await p.text() }; };
    const shown = (html: string) => up.filter((x) => html.includes(`/${x.id}/thumb`) || html.includes(x.id)).map((x) => x.id);

    let p = await page();
    expect(p.cache).toBe("no-store");
    expect(p.html).toContain("<h1>4 pictures</h1>");
    expect(p.html.indexOf(d.id)).toBeLessThan(p.html.indexOf(a.id));

    for (const why of ["checking", "not checked", "flagged as sensitive"]) {
      await drop.env.DB.prepare("UPDATE items SET blocked = ? WHERE id = ?").bind(why, a.id).run();
      p = await page();
      expect(shown(p.html)).toEqual([b.id, c.id, d.id]);
      expect(p.html).not.toContain("one.png");
    }
    await set(b.id, "expires_at = 1");
    expect(shown((await page()).html)).toEqual([c.id, d.id]);
    await realFetch(c.delete, { method: "POST" });
    expect(shown((await page()).html)).toEqual([d.id]);
    // a short id that was given out again belongs to a newer upload, which must not turn up here
    await set(d.id, "created_at = created_at + 100");
    await set(a.id, "expires_at = 1");
    expect((await page()).status).toBe(404);
  });

  it("answers like a single file while everything in it is on hold", async () => {
    const [a, b] = [await upload("a.png"), await upload("b.png")];
    await drop.queue.idle();
    const j = await (await album([a.id, b.id])).json() as Up;
    await set(a.id, "blocked = 'not checked'"); await set(b.id, "blocked = 'checking'");
    expect((await realFetch(j.url)).status).toBe(503);
    await set(b.id, "blocked = 'flagged as sensitive'");
    expect((await realFetch(j.url)).status).toBe(451);
  });

  it("takes only the caller's own files", async () => {
    const [mine, mine2, other] = [await upload("m.png", auth(TOKEN)), await upload("m2.png", auth(TOKEN)), await upload("o.png")];
    const no = await album([mine.id, other.id], auth(TOKEN));
    expect(no.status).toBe(404);
    expect((await no.json() as { missing: string[] }).missing).toEqual([other.id]);
    expect((await album([mine.id, mine2.id], {})).status).toBe(401);
    for (const bad of [[mine.id], [mine.id, mine.id], Array(21).fill(mine.id), "x", [mine.id, 5], [mine.id, null], [mine.id, "a'b--"]])
      expect((await album(bad, auth(TOKEN))).status).toBe(400);
    const j = await (await album([mine.id, mine2.id], auth(TOKEN))).json() as Up;
    const del = (t: string) => realFetch(`${drop.url}/api/albums/${j.id}`, { method: "DELETE", headers: auth(t) });
    const other2 = await (await album([other.id, (await upload("o2.png")).id])).json() as Up;
    expect((await realFetch(`${drop.url}/api/albums/${other2.id}`, { method: "DELETE", headers: auth(TOKEN) })).status).toBe(404);
    expect((await del(TOKEN)).status).toBe(200);
    expect((await realFetch(j.url)).status).toBe(404);
    expect((await realFetch(mine.url)).status).toBe(200);
  });

  it("without a token needs each file's deletion code and counts toward the daily cap", async () => {
    const h = { "x-turnstile": "ok" };
    const [a, b] = [await upload("a.png", h, "/api/public/upload"), await upload("b.png", h, "/api/public/upload")];
    await drop.queue.idle();
    const code = (u: Up) => u.delete.split("/").pop()!;
    const make = (items: unknown, headers: Record<string, string> = h) => album(items, headers, "/api/public/albums");
    const good = [a, b].map((u) => ({ id: u.id, token: code(u) }));
    expect((await make(good, {})).status).toBe(403);
    expect((await make([a.id, b.id])).status).toBe(404);
    expect((await make([good[0], { id: b.id, token: code(a) }])).status).toBe(404);
    const r = await make(good);
    expect(r.status).toBe(201);
    const j = await r.json() as Up;
    expect((await realFetch(j.url)).status).toBe(200);
    // two uploads and one album so far, five allowed
    expect([(await make(good)).status, (await make(good)).status, (await make(good)).status]).toEqual([201, 201, 429]);

    // the deletion link asks first and leaves the files alone
    expect((await realFetch(j.delete)).status).toBe(200);
    expect((await realFetch(j.url)).status).toBe(200);
    expect((await realFetch(j.delete, { method: "POST" })).status).toBe(200);
    expect((await realFetch(j.url)).status).toBe(404);
    expect((await realFetch(a.url)).status).toBe(200);
  });

  it("forgets albums whose files are all gone", async () => {
    const [a, b] = [await upload("a.png"), await upload("b.png")];
    const j = await (await album([a.id, b.id])).json() as Up;
    const rows = () => drop.env.DB.prepare("SELECT (SELECT COUNT(*) FROM albums WHERE id = ?1) + (SELECT COUNT(*) FROM album_items WHERE album_id = ?1) n").bind(j.id).first("n");
    await set(a.id, "expires_at = 1");
    await drop.runCleanup();
    expect(await rows()).toBe(2);
    await set(b.id, "expires_at = 1");
    await drop.runCleanup();
    expect(await rows()).toBe(0);
  });
});
