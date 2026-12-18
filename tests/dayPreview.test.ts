// Tap a day in the week strip to see what it holds — run with `npm test`. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayPreview } from "@/lib/dayPreview";
import { DEFAULT_CARDIO } from "@/components/CardioCard";
import { buildPlan } from "@/lib/plan";
import { CANONICAL_EQUIPMENT } from "@/lib/equipment";
import type { DayItem } from "@/lib/missed";

const TODAY = "2026-12-17"; // a Thursday

test("a later day shows the week plan's workout with the standard program's exercises, and its cardio", () => {
  const p = dayPreview("2026-12-18", TODAY, { choice: "pump", name: "Chest + Rear Delt Pump w/ Biceps" }, DEFAULT_CARDIO, []);
  assert.equal(p.when, "future");
  assert.deepEqual(p.items.map((i) => [i.kind, i.label, i.status]), [
    ["lift", "Chest + Rear Delt Pump w/ Biceps", "upcoming"],
    ["cardio", "StairMaster 40 min", "upcoming"],
  ]);
  const standard = buildPlan("pump", [...CANONICAL_EQUIPMENT]).exercises;
  assert.deepEqual(p.items[0].exercises.map((e) => e.name), standard.map((e) => e.name));
  assert.ok(p.items[0].exercises.every((e) => e.sets && e.reps));
  assert.equal(p.items[1].exercises.length, 0);
});

test("+Abs joins a lifting day's list; a rest day is Cardio Day with its own +Abs and +Forearms", () => {
  const lift = dayPreview("2026-12-19", TODAY, { choice: "push", name: "Chest", abs: true }, null, []);
  assert.deepEqual(lift.items.map((i) => i.label), ["Chest + Abs"], "no cardio when the cardio plan is off");
  assert.ok(lift.items[0].exercises.length > buildPlan("push", [...CANONICAL_EQUIPMENT]).exercises.length);
  const rest = dayPreview("2026-12-19", TODAY, { choice: "rest", name: "Rest", abs: true, forearms: true }, DEFAULT_CARDIO, []);
  assert.equal(rest.rest, true);
  assert.deepEqual(rest.items.map((i) => i.label), ["Abs", "Forearms", "Cardio Day"]);
  assert.ok(rest.items[0].exercises.length > 0 && rest.items[1].exercises.length > 0);
});

test("today keeps how it's going; a past day shows what was planned then and how it went", () => {
  const done: DayItem[] = [{ key: `${TODAY}:lift`, date: TODAY, kind: "lift", label: "Shoulders & Triceps", session: "push", status: "done" }];
  const today = dayPreview(TODAY, TODAY, { choice: "push", name: "Shoulders & Triceps" }, null, done);
  assert.deepEqual([today.when, today.items[0].status], ["today", "done"]);

  const past: DayItem[] = [
    { key: "2026-12-14:lift", date: "2026-12-14", kind: "lift", label: "Chest", session: "push", status: "missed" },
    { key: "2026-12-14:cardio", date: "2026-12-14", kind: "cardio", label: "StairMaster 40 min", status: "madeUp" },
  ];
  // The current week plan is ignored for a past day: it was judged by its own plan.
  const mon = dayPreview("2026-12-14", TODAY, { choice: "legs", name: "Legs" }, DEFAULT_CARDIO, past);
  assert.equal(mon.when, "past");
  assert.deepEqual(mon.items.map((i) => [i.label, i.status, i.exercises.length]), [
    ["Chest", "missed", 0],
    ["StairMaster 40 min", "madeUp", 0],
  ]);
  const untracked = dayPreview("2026-12-13", TODAY, { choice: "rest", name: "Rest" }, DEFAULT_CARDIO, []);
  assert.equal(untracked.tracked, false);
});
