// What a day of this week holds, for the Home week strip: tap a day to see it.
// Past days show what was planned then and how it went (lib/missed.ts). Today and later days show
// the current week plan and cardio plan, with the standard program's exercises. Nothing here is
// logged or started: workouts still start from the Today card.

import { CANONICAL_EQUIPMENT } from "@/lib/equipment";
import { cardioLabelFor, itemsFor, type DayItem, type ItemStatus } from "@/lib/missed";
import { buildPlan, type SessionKey } from "@/lib/plan";
import type { CardioPlan } from "@/components/CardioCard";
import type { DayPlan } from "@/lib/schedule";

export type PreviewExercise = { name: string; sets: string; reps: string };
export type PreviewItem = { kind: DayItem["kind"]; label: string; status: ItemStatus; exercises: PreviewExercise[] };
export type DayPreview = { date: string; when: "past" | "today" | "future"; rest: boolean; items: PreviewItem[]; tracked: boolean };

const exercisesFor = (session: SessionKey, withAbs = false): PreviewExercise[] =>
  buildPlan(session, [...CANONICAL_EQUIPMENT], { withAbs }).exercises.map((e) => ({ name: e.name, sets: e.sets, reps: e.reps }));

/**
 * One day's preview. `statusItems` are the day's items from weekStatus (past days and today);
 * `plan` is the week plan's entry for that weekday (used for today and later days).
 */
export function dayPreview(date: string, today: string, plan: DayPlan, cardio: CardioPlan | null, statusItems: DayItem[]): DayPreview {
  const when = date < today ? "past" : date === today ? "today" : "future";
  // Past days: what was planned then (as frozen by lib/missed.ts), without exercise lists.
  if (when === "past")
    return {
      date,
      when,
      rest: !statusItems.some((i) => i.kind === "lift"),
      tracked: statusItems.length > 0,
      items: statusItems.map((i) => ({ kind: i.kind, label: i.label, status: i.status, exercises: [] })),
    };
  // Today and later: the current plan. Legs always includes abs; "+Abs" adds them to other days.
  const planned = itemsFor(date, { ...plan, cardio: cardioLabelFor(plan, cardio) });
  const status = new Map(statusItems.map((i) => [i.key, i.status]));
  const absInLift = plan.choice !== "rest" && plan.choice !== "legs" && !!plan.abs;
  const items: PreviewItem[] = planned
    // Abs on a lifting day are part of that workout's list, not a separate entry; a rest day's
  // +Abs (and +Forearms) stay their own entries, as on the Today card.
    .filter((i) => !(i.kind === "abs" && absInLift))
    .map((i) => ({
      kind: i.kind,
      label: i.kind === "lift" && absInLift ? `${i.label} + Abs` : i.label,
      status: status.get(i.key) ?? "upcoming",
      exercises: i.session ? exercisesFor(i.session, i.kind === "lift" && absInLift) : [],
    }));
  return { date, when, rest: plan.choice === "rest", tracked: true, items };
}
