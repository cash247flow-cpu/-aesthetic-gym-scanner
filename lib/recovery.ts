// Optional recovery after lifting: a sauna (default 15 min) and/or a red light session (default 12), added
// from the workout screen like cardio. The choice is remembered for later workouts; each session
// done is logged against that workout (the same id its history entry gets). Phone only.

export type RecoveryKind = "sauna" | "redlight";
/** Which sessions to add after lifting; null = none. */
/** saunaMinutes / redlightMinutes: the chosen lengths (within LENGTH); missing = the default. */
export type RecoveryPlan = { sauna: boolean; redlight: boolean; saunaMinutes?: number; redlightMinutes?: number };

/** How long each timer can be set, in 1-minute steps: sauna 5–25, red light 5–20. */
export const LENGTH: Record<RecoveryKind, { min: number; max: number }> = {
  sauna: { min: 5, max: 25 },
  redlight: { min: 5, max: 20 },
};
export const SAUNA_MIN = LENGTH.sauna.min;
export const SAUNA_MAX = LENGTH.sauna.max;
export const clampMinutes = (kind: RecoveryKind, m: unknown): number | undefined =>
  typeof m === "number" && Number.isFinite(m) ? Math.min(LENGTH[kind].max, Math.max(LENGTH[kind].min, Math.round(m))) : undefined;
export const clampSauna = (m: unknown) => clampMinutes("sauna", m);
const FIELD: Record<RecoveryKind, "saunaMinutes" | "redlightMinutes"> = { sauna: "saunaMinutes", redlight: "redlightMinutes" };

/** A session's length on this plan: the chosen length, or the default. */
export const minutesFor = (kind: RecoveryKind, plan: RecoveryPlan | null): number =>
  clampMinutes(kind, plan?.[FIELD[kind]]) ?? RECOVERY[kind].minutes;

/** The plan with a new length for one session (clamped to its range). */
export const withMinutes = (plan: RecoveryPlan, kind: RecoveryKind, m: number): RecoveryPlan => ({ ...plan, [FIELD[kind]]: clampMinutes(kind, m) });
export type RecoveryEntry = { date: string; minutes: number };
export type RecoveryLog = Partial<Record<RecoveryKind, RecoveryEntry>>;

const PLAN_KEY = "ags:recovery";
const LOG_KEY = "ags:recovery:log";
const OFF = "off";
/** Older logs beyond this many workouts are dropped. */
const MAX_LOGGED = 120;

export const RECOVERY: Record<RecoveryKind, { label: string; minutes: number; note: string }> = {
  sauna: {
    label: "Sauna",
    minutes: 15,
    note:
      "Drink water before and after. Get out straight away if you feel dizzy, faint or sick. Skip it after alcohol or when you're unwell, and check with a doctor first if you have a heart condition or blood-pressure problems, or are pregnant.",
  },
  redlight: {
    label: "Red light",
    minutes: 12,
    note: "Follow your device's instructions for distance and time, and don't look straight into the lights. Use the eye protection that came with it, if any.",
  },
};

export const ORDER: RecoveryKind[] = ["sauna", "redlight"];

export const kindsOf = (plan: RecoveryPlan | null): RecoveryKind[] => (plan ? ORDER.filter((k) => plan[k]) : []);

export function loadRecoveryPlan(): RecoveryPlan | null {
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as RecoveryPlan | typeof OFF;
    if (parsed === OFF || typeof parsed !== "object" || !parsed) return null;
    const saunaMinutes = clampMinutes("sauna", parsed.saunaMinutes);
    const redlightMinutes = clampMinutes("redlight", parsed.redlightMinutes);
    const plan: RecoveryPlan = {
      sauna: parsed.sauna === true,
      redlight: parsed.redlight === true,
      ...(saunaMinutes ? { saunaMinutes } : {}),
      ...(redlightMinutes ? { redlightMinutes } : {}),
    };
    return plan.sauna || plan.redlight ? plan : null;
  } catch {
    return null;
  }
}

export function saveRecoveryPlan(plan: RecoveryPlan | null) {
  try {
    const keep = plan && (plan.sauna || plan.redlight) ? plan : OFF;
    localStorage.setItem(PLAN_KEY, JSON.stringify(keep));
  } catch {
    /* ignore */
  }
}

function loadAll(): Record<string, RecoveryLog> {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOG_KEY) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Every workout's recovery log (workout id → sessions done), for the weekly review. */
export function loadAllRecovery(): Record<string, RecoveryLog> {
  return loadAll();
}

/** Sessions and minutes per kind logged between two dates (inclusive), e.g. this week so far. */
export function recoveryTotals(from: string, to: string): Record<RecoveryKind, { sessions: number; minutes: number }> {
  const out: Record<RecoveryKind, { sessions: number; minutes: number }> = {
    sauna: { sessions: 0, minutes: 0 },
    redlight: { sessions: 0, minutes: 0 },
  };
  for (const log of Object.values(loadAll()))
    for (const k of ORDER) {
      const e = log?.[k];
      if (e && typeof e.date === "string" && e.date >= from && e.date <= to && Number.isFinite(e.minutes)) {
        out[k].sessions += 1;
        out[k].minutes += e.minutes;
      }
    }
  return out;
}

/** This workout's recovery log (sessions done so far). */
export function loadRecoveryLog(owner: string): RecoveryLog {
  return loadAll()[owner] ?? {};
}

/** Records (or replaces) one session for this workout. */
export function saveRecoverySession(owner: string, kind: RecoveryKind, entry: RecoveryEntry) {
  try {
    const all = loadAll();
    all[owner] = { ...all[owner], [kind]: entry };
    const owners = Object.keys(all);
    for (const old of owners.slice(0, Math.max(0, owners.length - MAX_LOGGED))) delete all[old];
    localStorage.setItem(LOG_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

/** Removes one session from this workout's log (undo). */
export function clearRecoverySession(owner: string, kind: RecoveryKind) {
  try {
    const all = loadAll();
    if (!all[owner]) return;
    delete all[owner][kind];
    if (Object.keys(all[owner]).length === 0) delete all[owner];
    localStorage.setItem(LOG_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}
