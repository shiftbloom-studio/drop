/**
 * Albums: 2 to 20 uploaded files under one link. An album only points at items. Every file was uploaded,
 * limited and checked on its own before, and the album page asks D1 for the current state of each one,
 * so a deleted, expired or held file is never shown. Routes live in index.ts, the page in html.ts.
 */
import type { Item } from "./index";
import { PUBLIC_OWNER } from "./public";
import { ownerFilter, randomString, timingSafeEqual, type Principal } from "./util";

export const ALBUM_MIN = 2;
export const ALBUM_MAX = 20;
/** 57^12 is about 70 bits. An album lists its files, so its link must not be guessable, unlike a five-character id. */
export const ALBUM_ID_LENGTH = 12;

export type Album = { id: string; created_at: number; delete_token: string; owner: string };
/** `token` is the item's deletion code. Without an API token it proves that the caller uploaded the file. */
type Wanted = { id: string; token: string };

/** Reads `{ "items": ["aB3dE", …] }`, or `{ "items": [{ "id", "token" }, …] }` for uploads without a token. */
export function readAlbumItems(body: unknown): Wanted[] | { error: string } {
  const raw = (body as { items?: unknown } | null)?.items;
  const size = `an album needs ${ALBUM_MIN} to ${ALBUM_MAX} different files`;
  if (!Array.isArray(raw) || raw.length > ALBUM_MAX) return { error: size };
  const out = new Map<string, Wanted>();
  for (const x of raw) {
    const id = typeof x === "string" ? x : (x as { id?: unknown } | null)?.id;
    const token = typeof x === "string" ? "" : (x as { token?: unknown } | null)?.token ?? "";
    if (typeof id !== "string" || typeof token !== "string" || !/^[A-Za-z0-9]{3,16}$/.test(id)) return { error: "items must be a list of file ids" };
    if (!out.has(id)) out.set(id, { id, token });
  }
  return out.size < ALBUM_MIN ? { error: size } : [...out.values()];
}

/** The wanted files that don't exist, have expired or belong to someone else. All three look the same to the caller. */
export async function missingFiles(db: D1Database, wanted: Wanted[], p: Principal, now: number): Promise<string[]> {
  const own = ownerFilter(p);
  const { results } = await db.prepare(
    `SELECT id, delete_token FROM items WHERE id IN (${wanted.map(() => "?").join(",")}) AND kind = 'file' AND (expires_at IS NULL OR expires_at > ?) AND ${own.sql}`
  ).bind(...wanted.map((w) => w.id), now, ...own.args).all<{ id: string; delete_token: string }>();
  const codes = new Map(results.map((r) => [r.id, r.delete_token]));
  // every upload without a token has the same owner, so there each file needs its own deletion code
  return wanted.filter((w) => {
    const code = codes.get(w.id);
    return code === undefined || (p.owner === PUBLIC_OWNER && !timingSafeEqual(code, w.token));
  }).map((w) => w.id);
}

export async function createAlbum(db: D1Database, ids: string[], owner: string, now: number): Promise<Album> {
  const album: Album = { id: randomString(ALBUM_ID_LENGTH), created_at: now, delete_token: randomString(24), owner };
  await db.batch([
    db.prepare("INSERT INTO albums (id, created_at, delete_token, owner) VALUES (?, ?, ?, ?)").bind(album.id, now, album.delete_token, owner),
    db.prepare(`INSERT INTO album_items (album_id, position, item_id) VALUES ${ids.map(() => "(?, ?, ?)").join(", ")}`).bind(...ids.flatMap((id, i) => [album.id, i, id])),
  ]);
  return album;
}

export const getAlbum = (db: D1Database, id: string) => db.prepare("SELECT * FROM albums WHERE id = ?").bind(id).first<Album>();

/**
 * The album's files that still exist, in order, held ones included (the caller must not show those).
 * Short ids are given out again after a deletion; an item newer than the album is somebody's new upload.
 */
export async function albumFiles(db: D1Database, album: Album, now: number): Promise<Item[]> {
  const { results } = await db.prepare(
    `SELECT items.* FROM album_items JOIN items ON items.id = album_items.item_id
     WHERE album_items.album_id = ? AND items.kind = 'file' AND items.created_at <= ? AND (items.expires_at IS NULL OR items.expires_at > ?)
     ORDER BY album_items.position`
  ).bind(album.id, album.created_at, now).all<Item>();
  return results;
}

/** Deletes the album, never its files. */
export const deleteAlbum = (db: D1Database, id: string) =>
  db.batch([db.prepare("DELETE FROM album_items WHERE album_id = ?").bind(id), db.prepare("DELETE FROM albums WHERE id = ?").bind(id)]);

/** Hourly: forget entries of deleted files, then albums with nothing left in them. */
export const pruneAlbums = (db: D1Database) =>
  db.batch([
    db.prepare("DELETE FROM album_items WHERE NOT EXISTS (SELECT 1 FROM items WHERE items.id = album_items.item_id)"),
    db.prepare("DELETE FROM albums WHERE NOT EXISTS (SELECT 1 FROM album_items WHERE album_items.album_id = albums.id)"),
  ]);
