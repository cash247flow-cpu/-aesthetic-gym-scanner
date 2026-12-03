// The workout in progress: its plan (so it can be reopened without a new photo) and its timer.
// The timer is stored as timestamps, so it keeps counting while the phone is locked or the app
// is closed, and pausing freezes it. One workout is active at a time. It lasts until it's ended,
// or until its day is over, except that a started workout carries on past midnight while it's
// still in use (last activity within IDLE_LIMIT_MS), so a late session can be left and resumed.
// It keeps the date it started on: its sets, cardio and history entry all belong to that day.

import type { MakeupFor } from "@/lib/missed";
import type { PlanResult, SessionKey } from "@/lib/plan";
import { todayStr } from "@/lib/habits";

export type ActiveWorkout = {
  date: string;
  session: SessionKey;
  withAbs: boolean;
  standard: boolean;
  plan: PlanResult;
  makeup?: MakeupFor;
  elapsedMs: number; // time banked before the current running stretch
  runningSince: number | null; // set while the timer runs
  started: boolean;
  /** Last time the workout was saved (opened, timer changed, a set ticked). */
  updatedAt?: number;
};

/** A workout started on an earlier day stays resumable while it was used within this long. */
export const IDLE_LIMIT_MS = 6 * 60 * 60 * 1000;

const KEY = "ags:active-workout";

export function loadActive(now = Date.now(), today = todayStr()): ActiveWorkout | null {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? "null") as ActiveWorkout | null;
    if (!a) return null;
    if (a.date === today) return a;
    // Past midnight: a started workout that was in use recently carries on (same day, same sets).
    // Otherwise a workout left open from an earlier day is over; its logged sets were already saved.
    const recent = typeof a.updatedAt === "number" && now - a.updatedAt >= 0 && now - a.updatedAt < IDLE_LIMIT_MS;
    return a.started && a.date < today && recent ? a : null;
  } catch {
    return null;
  }
}

export function saveActive(a: ActiveWorkout | null) {
  try {
    if (a) localStorage.setItem(KEY, JSON.stringify({ ...a, updatedAt: Date.now() }));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export const elapsedMs = (a: Pick<ActiveWorkout, "elapsedMs" | "runningSince">, now = Date.now()) =>
  a.elapsedMs + (a.runningSince ? now - a.runningSince : 0);

export const startTimer = (a: ActiveWorkout, now = Date.now()): ActiveWorkout =>
  a.runningSince ? a : { ...a, started: true, runningSince: now };

export const pauseTimer = (a: ActiveWorkout, now = Date.now()): ActiveWorkout =>
  a.runningSince ? { ...a, elapsedMs: elapsedMs(a, now), runningSince: null } : a;

/** 1:02:05 or 32:10 */
export function formatDuration(ms: number) {
  // Never negative: the screen's clock can lag the start stamp by up to a second.
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Same workout = same day, session and make-up target. */
export const sameWorkout = (a: ActiveWorkout | null, session: SessionKey, withAbs: boolean, makeup?: MakeupFor | null) =>
  !!a && a.session === session && a.withAbs === withAbs && (a.makeup?.date ?? null) === (makeup?.date ?? null);
