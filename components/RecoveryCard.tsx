"use client";

import { useEffect, useRef, useState } from "react";
import { beep, formatClock, unlockAudio, useWakeLock } from "@/components/RestTimer";
import {
  RECOVERY,
  LENGTH,
  clearRecoverySession,
  minutesFor,
  withMinutes,
  kindsOf,
  loadRecoveryLog,
  saveRecoverySession,
  type RecoveryKind,
  type RecoveryPlan,
} from "@/lib/recovery";

const today = () => new Date().toLocaleDateString("en-CA");

/**
 * Recovery after lifting: a timer for each chosen session (sauna 15 min, red light 12 min).
 * Each one is logged with this workout when its time runs out or "Done" is tapped (minutes
 * actually spent). Finished when every chosen session is done.
 */
export function RecoveryCard({
  owner,
  day,
  plan,
  onChange,
  onFinishedChange,
  onDone,
}: {
  /** The workout these sessions belong to (its history id). */
  owner: string;
  /** The workout's day (YYYY-MM-DD); defaults to today. */
  day?: string;
  plan: RecoveryPlan;
  onChange: (plan: RecoveryPlan | null) => void;
  onFinishedChange: (finished: boolean) => void;
  /** Called when the last chosen session is done. */
  onDone: () => void;
}) {
  const kinds = kindsOf(plan);
  const [log, setLog] = useState(() => loadRecoveryLog(owner));
  const allDone = kinds.length > 0 && kinds.every((k) => log[k]);

  useEffect(() => {
    onFinishedChange(allDone);
  }, [allDone, onFinishedChange]);

  function toggle(kind: RecoveryKind) {
    const next = { ...plan, [kind]: !plan[kind] };
    onChange(next.sauna || next.redlight ? next : null);
  }

  return (
    <div className="rounded-2xl border border-amber-400/40 bg-amber-400/5 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">Recovery · after lifting</p>
          <h3 className="text-lg font-semibold leading-tight">{kinds.map((k) => RECOVERY[k].label).join(" + ")}</h3>
        </div>
        <button type="button" onClick={() => onChange(null)} className="shrink-0 px-1 text-xs font-semibold text-zinc-500 hover:text-zinc-300">
          Remove
        </button>
      </div>

      <div role="group" aria-label="Recovery sessions" className="mt-3 flex flex-wrap gap-1.5">
        {(["sauna", "redlight"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={plan[k]}
            onClick={() => toggle(k)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition active:scale-95 ${
              plan[k] ? "border-amber-300 bg-amber-300 text-zinc-950" : "border-zinc-700 text-zinc-300 hover:border-amber-300"
            }`}
          >
            {RECOVERY[k].label} · {minutesFor(k, plan)} min
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3">
        {kinds.map((k) => (
          <RecoveryTimer
            key={k}
            kind={k}
            done={log[k]?.minutes ?? null}
            minutes={minutesFor(k, plan)}
            onMinutes={(m) => onChange(withMinutes(plan, k, m))}
            onDone={(minutes) => {
              saveRecoverySession(owner, k, { date: day ?? today(), minutes });
              const next = loadRecoveryLog(owner);
              setLog(next);
              if (kinds.every((x) => next[x])) onDone();
            }}
            onUndo={() => {
              clearRecoverySession(owner, k);
              setLog(loadRecoveryLog(owner));
            }}
          />
        ))}
      </div>
    </div>
  );
}

function RecoveryTimer({
  kind,
  done,
  minutes,
  onMinutes,
  onDone,
  onUndo,
}: {
  kind: RecoveryKind;
  done: number | null;
  /** This session's length (the chosen minutes, within LENGTH). */
  minutes: number;
  /** Changes the length (before the timer starts). */
  onMinutes?: (minutes: number) => void;
  onDone: (minutes: number) => void;
  onUndo: () => void;
}) {
  const { label, note } = RECOVERY[kind];
  // Timestamps rather than tick counting, like the rest and cardio timers.
  const [endAt, setEndAt] = useState<number | null>(null);
  const [pausedLeft, setPausedLeft] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const firedRef = useRef(false);

  const running = endAt !== null;
  const started = running || pausedLeft !== null;
  const left = running ? Math.max(0, (endAt - now) / 1000) : (pausedLeft ?? minutes * 60);
  const timeUp = running && left <= 0;

  useWakeLock(running && !timeUp);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  function finish(spentMinutes: number) {
    if (firedRef.current) return;
    firedRef.current = true;
    setEndAt(null);
    setPausedLeft(null);
    onDone(Math.max(1, Math.round(spentMinutes)));
  }

  useEffect(() => {
    if (!timeUp) return;
    navigator.vibrate?.([400, 150, 400, 150, 400]);
    beep();
    finish(minutes);
    // Only the moment time runs out matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp]);

  function start() {
    unlockAudio();
    firedRef.current = false;
    setNow(Date.now());
    setEndAt(Date.now() + (pausedLeft ?? minutes * 60) * 1000);
    setPausedLeft(null);
  }

  function pause() {
    setPausedLeft(left);
    setEndAt(null);
  }

  return (
    <section aria-label={`${label} timer`} className="rounded-xl bg-zinc-900 p-3">
      <div className="flex items-center gap-3">
        <span aria-hidden className="text-xl">
          {kind === "sauna" ? "♨️" : "🔴"}
        </span>
        <p className="min-w-0 flex-1 font-semibold">
          {label} · {minutes} min
        </p>
        {done !== null ? (
          <span className="text-sm font-semibold text-amber-300">✓ {done} min</span>
        ) : (
          <span className="font-mono text-2xl font-bold tabular-nums" aria-live="off">
            {formatClock(left)}
          </span>
        )}
      </div>

      {onMinutes && done === null && !started && (
        <div role="group" aria-label={`${label} length`} className="mt-2 flex items-center gap-2">
          <button
            type="button"
            aria-label={`${label}: 1 minute less`}
            disabled={minutes <= LENGTH[kind].min}
            onClick={() => onMinutes(minutes - 1)}
            className="grid h-9 w-9 place-items-center rounded-full bg-zinc-800 text-lg font-bold text-zinc-100 disabled:opacity-30"
          >
            −
          </button>
          <span className="min-w-[4.5rem] text-center text-sm font-semibold tabular-nums">{minutes} min</span>
          <button
            type="button"
            aria-label={`${label}: 1 minute more`}
            disabled={minutes >= LENGTH[kind].max}
            onClick={() => onMinutes(minutes + 1)}
            className="grid h-9 w-9 place-items-center rounded-full bg-zinc-800 text-lg font-bold text-zinc-100 disabled:opacity-30"
          >
            +
          </button>
          <span className="text-xs text-zinc-500">
            {LENGTH[kind].min}–{LENGTH[kind].max} min
          </span>
        </div>
      )}

      {done !== null ? (
        <button type="button" onClick={onUndo} className="mt-2 text-xs font-semibold text-zinc-500 hover:text-zinc-300">
          Undo
        </button>
      ) : (
        <div className="mt-2 flex gap-2">
          {running ? (
            <button type="button" onClick={pause} className="h-10 flex-1 rounded-full bg-zinc-800 text-sm font-semibold text-zinc-100">
              Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={start}
              className="h-10 flex-1 rounded-full bg-gradient-to-r from-amber-300 to-orange-300 text-sm font-semibold text-zinc-950 transition active:scale-95"
            >
              {started ? "Resume" : `Start ${label.toLowerCase()}`}
            </button>
          )}
          {started && (
            <button
              type="button"
              onClick={() => finish((minutes * 60 - left) / 60)}
              className="h-10 rounded-full border border-zinc-700 px-4 text-sm font-semibold text-zinc-300"
            >
              Done
            </button>
          )}
        </div>
      )}

      <p className="mt-2 text-xs text-zinc-400">{note}</p>
    </section>
  );
}
