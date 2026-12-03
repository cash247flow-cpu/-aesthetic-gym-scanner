// A workout in progress can be left and resumed, even past midnight — run with `npm test`.
// Synthetic, in-memory data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDLE_LIMIT_MS, loadActive, saveActive, type ActiveWorkout } from "@/lib/activeWorkout";

function fakeStorage() {
  const m = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
  };
  return { m, done: () => delete (globalThis as { localStorage?: unknown }).localStorage };
}

const workout = (over: Partial<ActiveWorkout> = {}): ActiveWorkout =>
  ({ date: "2026-12-02", session: "push", withAbs: false, standard: true, plan: {}, elapsedMs: 0, runningSince: null, started: true, ...over }) as ActiveWorkout;

test("a workout is resumable on its own day", () => {
  const s = fakeStorage();
  saveActive(workout({ started: false }));
  assert.equal(loadActive(Date.now(), "2026-12-02")?.session, "push");
  s.done();
});

test("a started workout carries on past midnight while it's in use, keeping its start date", () => {
  const s = fakeStorage();
  const t = Date.now();
  s.m.set("ags:active-workout", JSON.stringify(workout({ updatedAt: t - 15 * 60 * 1000 })));
  const a = loadActive(t, "2026-12-03");
  assert.equal(a?.date, "2026-12-02");
  assert.equal(a?.session, "push");
  s.done();
});

test("past midnight, an idle, unstarted or undated workout is over", () => {
  const s = fakeStorage();
  const t = Date.now();
  for (const w of [
    workout({ updatedAt: t - IDLE_LIMIT_MS }), // idle too long
    workout({ updatedAt: t - 60_000, started: false }), // never started
    workout(), // saved before activity was recorded
    workout({ updatedAt: t + 60_000 }), // clock went backwards
    workout({ date: "2026-12-04", updatedAt: t }), // a later day than today
  ]) {
    s.m.set("ags:active-workout", JSON.stringify(w));
    assert.equal(loadActive(t, "2026-12-03"), null, JSON.stringify(w));
  }
  s.done();
});

test("saving stamps the time of last activity", () => {
  const s = fakeStorage();
  const before = Date.now();
  saveActive(workout());
  const stored = JSON.parse(s.m.get("ags:active-workout")!) as ActiveWorkout;
  assert.ok(typeof stored.updatedAt === "number" && stored.updatedAt >= before);
  saveActive(null);
  assert.equal(s.m.has("ags:active-workout"), false);
  s.done();
});

test("finishing after midnight records the sets on the day the workout started", async () => {
  const s = fakeStorage();
  try {
    const { finishWorkout, loadHistory } = await import("@/lib/wins");
    const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA");
    s.m.set(
      "ags:log:Flat Dumbbell Press",
      JSON.stringify({
        date: yesterday,
        sets: [
          { weight: "60", reps: "12", done: true },
          { weight: "60", reps: "11", done: false }, // prefilled, never done
        ],
        prevSets: [],
        unit: "lb",
      }),
    );
    const sum = finishWorkout({ session: "Push Day", label: "Push Day", exercises: ["Flat Dumbbell Press"], unit: "lb", includeCardio: false, date: yesterday });
    assert.equal(sum.sets, 1);
    const h = loadHistory();
    assert.equal(h.length, 1);
    assert.equal(h[0].date, yesterday);
  } finally {
    s.done();
  }
});
