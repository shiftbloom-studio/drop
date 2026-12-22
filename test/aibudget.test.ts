import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { SqliteD1 } from "../src/node/bindings";
import { cachedVerdict, callsFor, dailyBudget, DEFAULT_DAILY_NEURONS, framesWithin, NEURONS_PER_CALL, neuronsUsed, storeVerdict, takeCall, verdictCovers, withinBudget } from "../src/aibudget";

describe("AI budget", () => {
  it("reads the budget, 0 meaning no cap", () => {
    expect(dailyBudget({})).toBe(DEFAULT_DAILY_NEURONS);
    expect(dailyBudget({ AI_DAILY_NEURONS: "0" })).toBe(0);
    expect(dailyBudget({ AI_DAILY_NEURONS: "1200" })).toBe(1200);
    expect(dailyBudget({ AI_DAILY_NEURONS: "nope" })).toBe(DEFAULT_DAILY_NEURONS);
    expect(withinBudget(1_000_000, 500, 0)).toBe(true);
  });

  it("refuses a GIF whose frames don't fit what is left", () => {
    const budget = 1000;
    expect(withinBudget(0, callsFor(), budget)).toBe(true);
    expect(withinBudget(budget - NEURONS_PER_CALL, callsFor(), budget)).toBe(false);
    expect(withinBudget(0, callsFor(120), budget)).toBe(false);
    expect(withinBudget(0, callsFor(framesWithin(budget)), budget)).toBe(true);
    expect(withinBudget(0, callsFor(framesWithin(budget) + 1), budget)).toBe(false);
  });

  it("counts calls and reuses only verdicts that cover the check", async () => {
    const db = new SqliteD1(":memory:");
    db.migrate(join(__dirname, "..", "migrations"));
    const d1 = db as unknown as D1Database;
    // ten checks at once, room for three calls
    const budget = 3 * NEURONS_PER_CALL + 1;
    const taken = await Promise.all(Array.from({ length: 10 }, () => takeCall(d1, budget, 1)));
    expect(taken.filter(Boolean)).toHaveLength(3);
    expect(await neuronsUsed(d1, 1)).toBe(3 * NEURONS_PER_CALL);
    expect(await takeCall(d1, NEURONS_PER_CALL - 1, 2)).toBe(false);
    expect(await takeCall(d1, budget, 2)).toBe(true);
    expect(await takeCall(d1, 0, 1)).toBe(true);

    await storeVerdict(d1, "aa", { nsfw: 0, frames: 0 });
    const v = await cachedVerdict(d1, "aa");
    expect(v).toMatchObject({ nsfw: 0, frames: 0 });
    expect(verdictCovers(v, false)).toBe(true);
    // a still check of a GIF doesn't clear it for a public upload
    expect(verdictCovers(v, true)).toBe(false);
    await storeVerdict(d1, "aa", { nsfw: 0, frames: 1 });
    expect(verdictCovers(await cachedVerdict(d1, "aa"), true)).toBe(true);
    // a full check is not replaced by a partial one
    await storeVerdict(d1, "aa", { nsfw: 0, frames: 0 });
    expect(await cachedVerdict(d1, "aa")).toMatchObject({ frames: 1 });
    expect(verdictCovers({ nsfw: 1, frames: 0 }, true)).toBe(true);
    expect(await cachedVerdict(d1, "aa", Math.floor(Date.now() / 1000) + 31 * 86400)).toBeNull();
    db.close();
    // no count, no call
    expect(await takeCall(d1, budget, 3)).toBe(false);
  });
});
