"use client";

import { useEffect, useState } from "react";
import { loadCardioPlan } from "@/components/CardioCard";
import { dayPreview, type DayPreview } from "@/lib/dayPreview";
import { HABITS, doneCount, loadHabitLogs, todayStr } from "@/lib/habits";
import { weekStatus, type DayItem, type ItemStatus } from "@/lib/missed";
import { loadWeek } from "@/lib/schedule";

type Day = { date: string; letter: string; num: number; trained: boolean; missed: boolean; madeUp: boolean; habits: number; items: DayItem[] };

/**
 * This week, Sunday to Saturday: a lime dot over days you trained, an amber dot over days with
 * a missed workout or cardio, a dashed ring on days you made up later, and a bar under each
 * day that fills in as you tick off habits. Tap a day to see what it holds (lib/dayPreview.ts);
 * tap it again to close. Browser-only data, so it renders after mount.
 */
export function WeekStrip() {
  const [days, setDays] = useState<Day[] | null>(null);
  const [today, setToday] = useState("");
  const [open, setOpen] = useState<DayPreview | null>(null);

  useEffect(() => {
    const t = todayStr();
    const logs = loadHabitLogs();
    setToday(t);
    setDays(
      weekStatus(t).map(({ date, items, trained }) => {
        const d = new Date(date + "T12:00");
        return {
          date,
          letter: d.toLocaleDateString(undefined, { weekday: "narrow" }),
          num: d.getDate(),
          trained,
          missed: items.some((i) => i.status === "missed" || i.status === "skipped"),
          madeUp: items.some((i) => i.status === "madeUp"),
          habits: doneCount(logs[date]) / HABITS.length,
          items,
        };
      }),
    );
  }, []);

  if (!days) return <div className="mt-5 h-[5.25rem]" aria-hidden />;
  const month = new Date(today + "T12:00").toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const toggle = (d: Day) =>
    setOpen((cur) =>
      cur?.date === d.date ? null : dayPreview(d.date, today, loadWeek()[new Date(d.date + "T12:00").getDay()], loadCardioPlan(), d.items),
    );

  return (
    <section className="mt-5" aria-label="This week">
      <p className="text-center text-sm font-semibold text-zinc-300">{month}</p>
      <ol className="mt-2 grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const isToday = d.date === today;
          const future = d.date > today;
          return (
            <li key={d.date}>
              <button
                type="button"
                onClick={() => toggle(d)}
                aria-pressed={open?.date === d.date}
                aria-label={`${d.date}${d.trained ? ", trained" : ""}${d.missed ? ", missed" : ""}${d.madeUp ? ", made up" : ""}, habits ${Math.round(d.habits * HABITS.length)}/${HABITS.length}. Show this day`}
                className={`relative flex w-full flex-col items-center rounded-full border py-2 transition active:scale-95 ${
                  open?.date === d.date
                    ? "border-zinc-100 bg-zinc-800"
                    : isToday
                      ? "border-lime-400 bg-lime-400/10"
                      : d.madeUp
                        ? "border-dashed border-lime-400/70 bg-zinc-900/60"
                        : "border-zinc-800 bg-zinc-900/60"
                } ${future && open?.date !== d.date ? "opacity-50" : ""}`}
              >
              <span
                aria-hidden
                className={`absolute -top-1 h-2 w-2 rounded-full ${
                  d.missed
                    ? "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)]"
                    : d.trained
                      ? "bg-lime-400 shadow-[0_0_6px_rgba(198,244,50,0.8)]"
                      : "bg-transparent"
                }`}
              />
              <span className="text-[11px] text-zinc-400">{d.letter}</span>
              <span className={`text-sm font-semibold tabular-nums ${isToday ? "text-lime-300" : "text-zinc-100"}`}>
                {String(d.num).padStart(2, "0")}
              </span>
              <span aria-hidden className="mt-1 h-1 w-5 overflow-hidden rounded-full bg-zinc-800">
                <span className="block h-full rounded-full bg-lime-400" style={{ width: `${d.habits * 100}%` }} />
              </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-1.5 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
        <span>
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-lime-400 align-middle" />
          Trained
        </span>
        <span>
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" />
          Missed
        </span>
        <span>
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border border-dashed border-lime-400 align-middle" />
          Made up
        </span>
        <span>
          <span className="mr-1 inline-block h-1 w-3 rounded-full bg-lime-400 align-middle" />
          Habits
        </span>
      </p>
      {open && <DayPanel day={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

const STATUS: Record<ItemStatus, { text: string; cls: string }> = {
  done: { text: "Done", cls: "text-lime-300" },
  madeUp: { text: "Made up", cls: "text-lime-300" },
  missed: { text: "Missed", cls: "text-amber-300" },
  skipped: { text: "Skipped", cls: "text-zinc-400" },
  upcoming: { text: "Planned", cls: "text-zinc-400" },
};

/** The tapped day: its planned workout(s) and cardio, and for today and later, the exercises. */
function DayPanel({ day, onClose }: { day: DayPreview; onClose: () => void }) {
  const title = new Date(day.date + "T12:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  return (
    <div role="region" aria-label={`Plan for ${title}`} className="mt-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            {day.when === "past" ? "Planned that day" : day.when === "today" ? "Today" : "Coming up"}
          </p>
          <h3 className="text-lg font-semibold leading-tight">{title}</h3>
        </div>
        <button type="button" onClick={onClose} className="px-1 text-xs font-semibold text-zinc-500 hover:text-zinc-300">
          Close
        </button>
      </div>

      {!day.tracked ? (
        <p className="mt-2 text-sm text-zinc-400">Not tracked: this was before the app started keeping track of missed days.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {day.rest && !day.items.some((i) => i.kind === "lift") && day.when !== "past" && (
            <li className="text-sm text-zinc-300">Rest day from lifting.</li>
          )}
          {day.items.map((it) => (
            <li key={it.kind + it.label} className="rounded-xl bg-zinc-950/60 p-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">
                  {it.kind === "cardio" ? "🏃 " : "🏋️ "}
                  {it.label}
                </span>
                <span className={`shrink-0 text-xs font-semibold ${STATUS[it.status].cls}`}>{STATUS[it.status].text}</span>
              </div>
              {it.exercises.length > 0 && (
                <details open={day.when === "future"} className="mt-2">
                  <summary className="cursor-pointer text-xs font-semibold text-lime-300">{it.exercises.length} exercises</summary>
                  <ol className="mt-2 space-y-1 text-sm">
                    {it.exercises.map((e, i) => (
                      <li key={e.name + i} className="flex justify-between gap-3">
                        <span className="min-w-0 text-zinc-200">{e.name}</span>
                        <span className="shrink-0 tabular-nums text-zinc-500">
                          {e.sets} × {e.reps}
                        </span>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {day.when !== "past" && (
        <p className="mt-3 text-[11px] text-zinc-500">
          {day.when === "future" ? "From your week plan; editing the week changes it. " : ""}Exercises are the standard program; swaps you&apos;ve saved apply when you start.
        </p>
      )}
    </div>
  );
}
