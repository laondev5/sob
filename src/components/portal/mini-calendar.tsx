"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { cn } from "@/lib/utils";

export type CalendarMark = {
  /** Local programme date, `YYYY-MM-DD`, already resolved to West Africa Time
   * by the server. The grid never re-derives it from a Date, so a browser in
   * another timezone cannot move a class to the day before. */
  date: string;
  label: string;
  tone: Tone;
  detail?: string;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function key(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Month grid for the portal rail. Days carrying a class get a coloured dot in
 * the module's tone; tapping a day reveals what happens on it.
 */
export function MiniCalendar({ today, marks }: { today: string; marks: CalendarMark[] }) {
  const reduceMotion = useReducedMotion() ?? false;
  const [anchor] = useState(() => {
    const [y, m] = today.split("-").map(Number);
    return { year: y!, month: m! - 1 };
  });
  const [cursor, setCursor] = useState(anchor);
  const byDate = useMemo(() => {
    const map = new Map<string, CalendarMark[]>();
    for (const mark of marks) {
      const list = map.get(mark.date) ?? [];
      list.push(mark);
      map.set(mark.date, list);
    }
    return map;
  }, [marks]);

  const firstOfMonth = new Date(cursor.year, cursor.month, 1);
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  // Monday-first: JS getDay() is Sunday-first, so Sunday becomes column 6.
  const leading = (firstOfMonth.getDay() + 6) % 7;

  const cells: (string | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => key(cursor.year, cursor.month, i + 1)),
  ];

  const defaultSelected = marks.some((mark) => mark.date === today)
    ? today
    : (marks[0]?.date ?? today);
  const [selected, setSelected] = useState(defaultSelected);
  const selectedMarks = byDate.get(selected) ?? [];

  function shift(direction: -1 | 1) {
    setCursor((current) => {
      const next = new Date(current.year, current.month + direction, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  const monthLabel = firstOfMonth.toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
  const isCurrentMonth = anchor.year === cursor.year && anchor.month === cursor.month;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold text-heading">{monthLabel}</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => shift(-1)}
            aria-label="Previous month"
            className="press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => setCursor(anchor)}
              className="press rounded-lg px-2 py-1 text-[11.5px] font-semibold text-accent-strong hover:bg-accent-soft"
            >
              Today
            </button>
          )}
          <button
            type="button"
            onClick={() => shift(1)}
            aria-label="Next month"
            className="press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div role="grid" aria-label="Class calendar" className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((day) => (
          <div key={day} className="pb-1 text-center text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
            {day}
          </div>
        ))}
        {cells.map((date, i) =>
          date === null ? (
            <div key={`pad-${i}`} aria-hidden="true" />
          ) : (
            <DayCell
              key={date}
              date={date}
              day={Number(date.slice(-2))}
              marks={byDate.get(date) ?? []}
              isToday={date === today}
              isSelected={date === selected}
              onSelect={setSelected}
              reduceMotion={reduceMotion}
            />
          ),
        )}
      </div>

      <div className="rounded-xl border border-border-soft bg-surface-2 p-3">
        {selectedMarks.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">
            Nothing scheduled on{" "}
            <b className="text-heading">
              {new Date(`${selected}T12:00:00`).toLocaleDateString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </b>
            .
          </p>
        ) : (
          <ul className="space-y-2">
            {selectedMarks.map((mark) => (
              <li key={`${mark.date}-${mark.label}`} className="flex items-start gap-2.5">
                <span
                  className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--tint)]"
                  style={toneStyle(mark.tone)}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block truncate text-[12.5px] font-semibold text-heading">
                    {mark.label}
                  </span>
                  {mark.detail && (
                    <span className="block truncate text-[11.5px] text-muted-foreground">
                      {mark.detail}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function DayCell({
  date,
  day,
  marks,
  isToday,
  isSelected,
  onSelect,
  reduceMotion,
}: {
  date: string;
  day: number;
  marks: CalendarMark[];
  isToday: boolean;
  isSelected: boolean;
  onSelect: (date: string) => void;
  reduceMotion: boolean;
}) {
  const has = marks.length > 0;
  return (
    <div role="gridcell" className="relative">
      {isSelected && !reduceMotion && (
        <motion.span
          layoutId="calendar-selected"
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className="absolute inset-0 rounded-lg bg-primary"
        />
      )}
      {isSelected && reduceMotion && <span className="absolute inset-0 rounded-lg bg-primary" />}
      <button
        type="button"
        onClick={() => onSelect(date)}
        aria-label={`${date}${has ? ` · ${marks.length} scheduled` : ""}`}
        aria-pressed={isSelected}
        className={cn(
          "press relative flex h-9 w-full flex-col items-center justify-center rounded-lg text-[12.5px] font-semibold transition-colors",
          isSelected ? "text-primary-contrast" : "text-heading hover:bg-surface-2",
          !isSelected && isToday && "ring-1 ring-accent",
        )}
      >
        {day}
        {has && (
          <span className="mt-0.5 flex gap-0.5" aria-hidden="true">
            {marks.slice(0, 3).map((mark) => (
              <span
                key={mark.label}
                className={cn("h-1 w-1 rounded-full", isSelected ? "bg-current opacity-80" : "bg-accent")}
              />
            ))}
          </span>
        )}
      </button>
    </div>
  );
}
