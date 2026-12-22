/**
 * Cost guards for the Workers AI image check.
 *
 * - A daily budget in neurons (AI_DAILY_NEURONS, default 1000, "0" = no cap). Every model call takes
 *   a fixed estimate out of it before it is made, so parallel checks can't run past it together. Once it is spent, uploads without a token that need the check are
 *   refused until the next UTC day, and a check that runs out half way leaves the image on hold. Images
 *   uploaded with a token are stored without alt text and NSFW flag instead. No image is ever shown
 *   without the check it would otherwise get.
 * - A verdict cache by SHA-256: the same bytes are checked once, later uploads reuse the answer (and get
 *   no alt text). Only the checksum and the answer are kept, for 30 days.
 *
 * Pure helpers here; the D1 calls take the database as an argument.
 */
import { utcDay } from "./public";

/** Neurons one moondream call costs, rounded up from measured use (about 21 per call, Dec 2026). */
export const NEURONS_PER_CALL = 25;
/** Default daily budget: 20 still images. A tenth of the 10,000 neurons Workers AI gives an account for free each day. */
export const DEFAULT_DAILY_NEURONS = 1000;
/** How long a cached verdict is reused. */
export const VERDICT_TTL_SECONDS = 30 * 86400;

export type BudgetEnv = { AI_DAILY_NEURONS?: string };

/** The daily budget in neurons; 0 means no cap. */
export function dailyBudget(env: BudgetEnv) {
  const n = Number(env.AI_DAILY_NEURONS);
  return env.AI_DAILY_NEURONS !== undefined && env.AI_DAILY_NEURONS !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_DAILY_NEURONS;
}

/** Model calls the check of one image needs: alt text and the question, plus one per GIF frame for uploads without a token. */
export const callsFor = (frames = 0) => 2 + Math.max(0, frames);

/** The most GIF frames a whole day's budget can check. */
export const framesWithin = (budget: number) => (budget === 0 ? Infinity : Math.max(0, Math.floor(budget / NEURONS_PER_CALL) - callsFor()));

/** Is there room for `calls` more model calls today? */
export function withinBudget(used: number, calls: number, budget: number) {
  return budget === 0 || used + calls * NEURONS_PER_CALL <= budget;
}

type DB = D1Database;

export async function neuronsUsed(db: DB, day = utcDay()) {
  const row = await db.prepare("SELECT neurons FROM ai_usage WHERE day = ?").bind(day).first<{ neurons: number }>().catch(() => null);
  return row?.neurons ?? 0;
}

/**
 * Takes one model call out of today's budget; false when it doesn't fit, and then the call must not be made.
 * One statement checks and counts, so two checks can't both take the last call. With a budget, a count that
 * can't be read or written means no call.
 */
export async function takeCall(db: DB, budget: number, day = utcDay()): Promise<boolean> {
  try {
    const row = await db.prepare(
      `INSERT INTO ai_usage (day, neurons) SELECT ?1, ?2 WHERE ?3 = 0 OR ?2 <= ?3
       ON CONFLICT (day) DO UPDATE SET neurons = neurons + ?2 WHERE ?3 = 0 OR neurons + ?2 <= ?3
       RETURNING neurons`,
    ).bind(day, NEURONS_PER_CALL, budget).first<{ neurons: number }>();
    return !!row;
  } catch (e) {
    console.error("AI budget: count failed", String(e));
    return budget === 0;
  }
}

export type Verdict = { nsfw: number; frames: number };

/** A verdict for these bytes from the last 30 days. `frames` is 1 when every GIF frame was checked. */
export async function cachedVerdict(db: DB, sha256: string | null | undefined, now = Math.floor(Date.now() / 1000)): Promise<Verdict | null> {
  if (!sha256) return null;
  return db.prepare("SELECT nsfw, frames FROM image_checks WHERE sha256 = ? AND checked_at > ?").bind(sha256, now - VERDICT_TTL_SECONDS)
    .first<Verdict>().catch(() => null);
}

export async function storeVerdict(db: DB, sha256: string | null | undefined, v: Verdict, now = Math.floor(Date.now() / 1000)) {
  if (!sha256) return;
  // a full check (all GIF frames) is never replaced by a partial one
  await db.prepare("INSERT INTO image_checks (sha256, nsfw, frames, checked_at) VALUES (?, ?, ?, ?) ON CONFLICT (sha256) DO UPDATE SET nsfw = excluded.nsfw, frames = excluded.frames, checked_at = excluded.checked_at WHERE excluded.frames >= image_checks.frames")
    .bind(sha256, v.nsfw, v.frames, now).run().catch(() => null);
}

/** May a cached verdict stand in for a check? A GIF without a token needs one that covered every frame. */
export const verdictCovers = (v: Verdict | null, needsFrames: boolean) => !!v && (!needsFrames || v.frames === 1 || v.nsfw === 1);

export async function pruneAiTables(db: DB, now = Math.floor(Date.now() / 1000)) {
  await db.prepare("DELETE FROM ai_usage WHERE day < ?").bind(utcDay(now * 1000) - 7).run().catch(() => null);
  await db.prepare("DELETE FROM image_checks WHERE checked_at < ?").bind(now - VERDICT_TTL_SECONDS).run().catch(() => null);
}
