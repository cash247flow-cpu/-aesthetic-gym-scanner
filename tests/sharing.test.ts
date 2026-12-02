// Weekly Wins metric selection and referral links — run with `npm test`. Example data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeWeek, type ReviewInput } from "@/lib/review/metrics";
import { periodFor } from "@/lib/review/period";
import { defaultWins, winCandidates, type WinKey, type WinMetric } from "@/lib/review/winsCard";
import { referralLink, referralToken } from "@/lib/achievements/sharePrefs";

const W = periodFor("2026-10-20", 0);
const base: ReviewInput = {
  history: [],
  achievements: [],
  body: [],
  goal: null,
  habitLogs: {},
  meals: {},
  intake: [],
  targets: { protein: 155, carbs: 70, fat: 60 },
  scheduleFor: () => null,
  cardio: {},
  photos: [],
};

test("Weekly Wins: nothing recorded → nothing offered (no fabricated zeros)", () => {
  assert.deepEqual(winCandidates(computeWeek(base, W), "lb"), []);
});

test("Weekly Wins: only recorded metrics; body numbers offered but never selected by default", () => {
  const m = computeWeek(
    {
      ...base,
      history: [{ date: "2026-10-19", session: "Pull Day", label: "Pull Day", volumeLb: 12000, sets: 22, prs: 0, cardioMin: 30, exercises: ["Meadows Row"] }],
      body: [
        { id: "a", date: "2026-10-12", weightLb: 201, source: "manual" },
        { id: "b", date: "2026-10-14", weightLb: 200, source: "manual" },
        { id: "c", date: "2026-10-19", weightLb: 199, source: "manual", waistIn: 36 },
        { id: "d", date: "2026-10-23", weightLb: 198, source: "manual", waistIn: 35.5 },
      ],
      scheduleFor: () => [
        { key: "1", date: "2026-10-19", kind: "lift", label: "Pull Day", status: "done" },
        { key: "2", date: "2026-10-21", kind: "lift", label: "Push Day", status: "missed" },
      ],
    },
    W,
  );
  const c = winCandidates(m, "lb");
  assert.deepEqual(c.map((x) => x.key), ["workouts", "cardio", "volume", "weight", "waist"]);
  assert.equal(c.find((x) => x.key === "workouts")!.value, "1/2");
  assert.equal(c.find((x) => x.key === "weight")!.value, "−2 lb"); // 198.5 avg vs 200.5
  assert.equal(c.find((x) => x.key === "waist")!.value, "−0.5 in");
  assert.ok(!c.some((x) => x.key === "prs")); // no PRs → no "0 PRs" tile
  assert.deepEqual(defaultWins(c), ["workouts", "cardio", "volume"]);
  assert.equal(winCandidates(m, "kg").find((x) => x.key === "waist")!.value, "−1.3 cm");
});

test("referral: random opaque tokens and links only for a configured https base", () => {
  const a = referralToken();
  const b = referralToken();
  assert.match(a, /^[A-Za-z0-9]{12}$/);
  assert.notEqual(a, b); // (no storage in tests, so each call is fresh)
  assert.equal(referralLink(null), null);
  const link = referralLink("https://example.com/join", "AbCdEfGh2345", "Coach Sam!");
  assert.equal(link, "https://example.com/join?ref=AbCdEfGh2345&coach=coach-sam");
  assert.ok(!/local-|@|%40/.test(link!)); // no profile id or email
});

test("weekly wins: sauna and red light minutes can go on the card, after the training numbers", () => {
  const rec = (sauna: number, redlight: number) => ({
    ...computeWeek(base, W),
    recovery: { sauna: { sessions: sauna ? 1 : 0, minutes: sauna }, redlight: { sessions: redlight ? 1 : 0, minutes: redlight } },
  });
  const both = winCandidates(rec(25, 12), "lb").find((x) => x.key === "recovery");
  assert.deepEqual(both, { key: "recovery", value: "37", label: "Sauna & red light minutes", sub: "Sauna 25 · Red light 12" });
  assert.equal(winCandidates(rec(0, 12), "lb").find((x) => x.key === "recovery")?.sub, "Red light 12");
  // Nothing logged (or an older saved review without these numbers): not offered, never a zero.
  assert.equal(winCandidates(rec(0, 0), "lb").find((x) => x.key === "recovery"), undefined);
  const old = { ...computeWeek(base, W), recovery: undefined };
  assert.equal(winCandidates(old, "lb").find((x) => x.key === "recovery"), undefined);
});

test("weekly wins: sauna and red light minutes are a default pick, taking the fourth spot when needed", () => {
  const recovery = { sauna: { sessions: 1, minutes: 15 }, redlight: { sessions: 0, minutes: 0 } };
  const win = (key: WinKey, body = false): WinMetric => ({ key, value: "1", label: key, ...(body ? { body } : {}) });
  // Four other wins: recovery replaces the fourth (here "lb lifted").
  const full = [win("workouts"), win("prs"), win("habits"), win("cardio"), win("volume"), win("recovery"), win("weight", true)];
  assert.deepEqual(defaultWins(full), ["workouts", "prs", "habits", "recovery"]);
  // Fewer wins: simply included.
  assert.deepEqual(defaultWins([win("workouts"), win("recovery")]), ["workouts", "recovery"]);
  // Not logged: defaults unchanged.
  assert.deepEqual(defaultWins(full.filter((x) => x.key !== "recovery")), ["workouts", "prs", "habits", "cardio"]);
  // From real metrics: the card's display order is unchanged (recovery listed after volume).
  const m = { ...computeWeek(base, W), recovery };
  const keys = winCandidates(m, "lb").map((x) => x.key);
  assert.equal(keys[keys.length - 1], "recovery");
  assert.ok(defaultWins(winCandidates(m, "lb")).includes("recovery"));
});

test("weekly wins: the sauna & red light item can carry an all-time line", () => {
  const m = { ...computeWeek(base, W), recovery: { sauna: { sessions: 2, minutes: 25 }, redlight: { sessions: 1, minutes: 12 } } };
  const rec = (extra?: { recoveryAllTimeMinutes?: number }) => winCandidates(m, "lb", extra).find((x) => x.key === "recovery");
  assert.equal(rec({ recoveryAllTimeMinutes: 240 })?.sub2, "All time 240 min");
  assert.equal(rec({ recoveryAllTimeMinutes: 1500 })?.sub2, "All time 1,500 min");
  assert.equal(rec()?.sub2, undefined); // not given: no line
  assert.equal(rec({ recoveryAllTimeMinutes: 10 })?.sub2, undefined); // less than this week's own minutes: inconsistent, left out
  assert.equal(rec({ recoveryAllTimeMinutes: 240 })?.sub, "Sauna 25 · Red light 12"); // the first line is unchanged
});
