// Sauna / red light after workouts — run with `npm test`.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as r from "@/lib/recovery";

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

beforeEach(() => store.clear());

test("the sessions are 15-minute sauna and 12-minute red light, each with a safety note and no health claims", () => {
  assert.equal(r.RECOVERY.sauna.minutes, 15);
  assert.equal(r.RECOVERY.redlight.minutes, 12);
  assert.match(r.RECOVERY.sauna.note, /dizzy/);
  assert.match(r.RECOVERY.sauna.note, /heart condition|blood-pressure/);
  assert.match(r.RECOVERY.redlight.note, /device's instructions/);
  for (const k of r.ORDER) assert.doesNotMatch(r.RECOVERY[k].note, /burn fat|detox|heal|cure|boost|recover faster/i);
});

test("off by default; the choice is remembered; choosing nothing is the same as off", () => {
  assert.equal(r.loadRecoveryPlan(), null);
  r.saveRecoveryPlan({ sauna: true, redlight: false });
  assert.deepEqual(r.loadRecoveryPlan(), { sauna: true, redlight: false });
  assert.deepEqual(r.kindsOf(r.loadRecoveryPlan()), ["sauna"]);
  r.saveRecoveryPlan({ sauna: true, redlight: true });
  assert.deepEqual(r.kindsOf(r.loadRecoveryPlan()), ["sauna", "redlight"]);
  r.saveRecoveryPlan({ sauna: false, redlight: false });
  assert.equal(r.loadRecoveryPlan(), null);
  r.saveRecoveryPlan(null);
  assert.equal(r.loadRecoveryPlan(), null);
  store.set("ags:recovery", "not json");
  assert.equal(r.loadRecoveryPlan(), null);
});

test("each workout keeps its own log; undo removes one session", () => {
  r.saveRecoverySession("2026-12-01|Push", "sauna", { date: "2026-12-01", minutes: 15 });
  r.saveRecoverySession("2026-12-01|Push", "redlight", { date: "2026-12-01", minutes: 9 });
  r.saveRecoverySession("2026-12-02|Legs", "sauna", { date: "2026-12-02", minutes: 12 });
  assert.deepEqual(r.loadRecoveryLog("2026-12-01|Push"), {
    sauna: { date: "2026-12-01", minutes: 15 },
    redlight: { date: "2026-12-01", minutes: 9 },
  });
  r.clearRecoverySession("2026-12-01|Push", "redlight");
  assert.deepEqual(r.loadRecoveryLog("2026-12-01|Push"), { sauna: { date: "2026-12-01", minutes: 15 } });
  assert.deepEqual(r.loadRecoveryLog("2026-12-02|Legs"), { sauna: { date: "2026-12-02", minutes: 12 } });
  assert.deepEqual(r.loadRecoveryLog("unknown"), {});
});

test("stored under ags: keys, so backup, restore and Delete everything cover them", () => {
  r.saveRecoveryPlan({ sauna: true, redlight: false });
  r.saveRecoverySession("w", "sauna", { date: "2026-12-01", minutes: 15 });
  assert.ok([...store.keys()].every((k) => k.startsWith("ags:")));
});

test("weekly totals count sessions and minutes logged between two dates, inclusive", () => {
  r.saveRecoverySession("2026-11-15|Push", "sauna", { date: "2026-11-15", minutes: 15 });
  r.saveRecoverySession("2026-11-16|Legs", "sauna", { date: "2026-11-16", minutes: 10 });
  r.saveRecoverySession("2026-11-16|Legs", "redlight", { date: "2026-11-16", minutes: 12 });
  r.saveRecoverySession("2026-11-14|Pull", "sauna", { date: "2026-11-14", minutes: 15 }); // the week before
  assert.deepEqual(r.recoveryTotals("2026-11-15", "2026-11-18"), {
    sauna: { sessions: 2, minutes: 25 },
    redlight: { sessions: 1, minutes: 12 },
  });
  assert.deepEqual(r.recoveryTotals("2026-11-20", "2026-11-21"), { sauna: { sessions: 0, minutes: 0 }, redlight: { sessions: 0, minutes: 0 } });
});

test("the sauna length is adjustable from 5 to 25 minutes (default 15) and remembered; red light stays 12", () => {
  assert.equal(r.minutesFor("sauna", null), 15);
  assert.equal(r.minutesFor("redlight", { sauna: true, redlight: true, saunaMinutes: 25 }), 12);
  r.saveRecoveryPlan({ sauna: true, redlight: false, saunaMinutes: 22 });
  assert.equal(r.minutesFor("sauna", r.loadRecoveryPlan()), 22);
  // Out-of-range or broken values are clamped or ignored, never trusted.
  store.set("ags:recovery", JSON.stringify({ sauna: true, redlight: false, saunaMinutes: 90 }));
  assert.equal(r.minutesFor("sauna", r.loadRecoveryPlan()), 25);
  store.set("ags:recovery", JSON.stringify({ sauna: true, redlight: false, saunaMinutes: 1 }));
  assert.equal(r.minutesFor("sauna", r.loadRecoveryPlan()), 5);
  store.set("ags:recovery", JSON.stringify({ sauna: true, redlight: false, saunaMinutes: "lots" }));
  assert.equal(r.minutesFor("sauna", r.loadRecoveryPlan()), 15);
  assert.equal(r.clampSauna(17.6), 18);
});

test("the red light length is adjustable from 5 to 20 minutes (default 12), separately from the sauna", () => {
  assert.equal(r.minutesFor("redlight", null), 12);
  const plan = r.withMinutes({ sauna: true, redlight: true, saunaMinutes: 22 }, "redlight", 18);
  assert.deepEqual(plan, { sauna: true, redlight: true, saunaMinutes: 22, redlightMinutes: 18 });
  r.saveRecoveryPlan(plan);
  assert.equal(r.minutesFor("redlight", r.loadRecoveryPlan()), 18);
  assert.equal(r.minutesFor("sauna", r.loadRecoveryPlan()), 22);
  assert.equal(r.withMinutes(plan, "redlight", 30).redlightMinutes, 20); // capped at 20
  assert.equal(r.withMinutes(plan, "redlight", 2).redlightMinutes, 5);
  store.set("ags:recovery", JSON.stringify({ sauna: false, redlight: true, redlightMinutes: 99 }));
  assert.equal(r.minutesFor("redlight", r.loadRecoveryPlan()), 20);
});

test("all-time totals stay exact when old workouts leave the detailed log", () => {
  // 125 workouts, one 10-minute sauna each, then a 12-minute red light on the newest.
  for (let i = 0; i < 125; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    r.saveRecoverySession(`${d}|Push`, "sauna", { date: d, minutes: 10 });
  }
  r.saveRecoverySession("2026-05-05|Push", "redlight", { date: "2026-05-05", minutes: 12 });
  const log = JSON.parse(store.get("ags:recovery:log")!);
  assert.equal(Object.keys(log).length, r.MAX_LOGGED); // the detailed log stays bounded
  assert.deepEqual(JSON.parse(store.get("ags:recovery:archived")!), {
    sauna: { sessions: 5, minutes: 50 },
    redlight: { sessions: 0, minutes: 0 },
  });
  assert.deepEqual(r.recoveryAllTime(), { sauna: { sessions: 125, minutes: 1250 }, redlight: { sessions: 1, minutes: 12 } });
  // A broken archive counts as zero rather than breaking the totals.
  store.set("ags:recovery:archived", "not json");
  assert.equal(r.recoveryAllTime().sauna.sessions, 120);
});

test("all-time totals can stop at a date (an older week's card doesn't count later sessions)", () => {
  r.saveRecoverySession("2026-11-10|Pull", "sauna", { date: "2026-11-10", minutes: 15 });
  r.saveRecoverySession("2026-11-16|Push", "sauna", { date: "2026-11-16", minutes: 20 });
  r.saveRecoverySession("2026-11-25|Legs", "redlight", { date: "2026-11-25", minutes: 12 });
  assert.deepEqual(r.recoveryAllTime("2026-11-21"), { sauna: { sessions: 2, minutes: 35 }, redlight: { sessions: 0, minutes: 0 } });
  assert.deepEqual(r.recoveryAllTime(), { sauna: { sessions: 2, minutes: 35 }, redlight: { sessions: 1, minutes: 12 } });
});
