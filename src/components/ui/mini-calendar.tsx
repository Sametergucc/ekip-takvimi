"use client";

import { useEffect, useMemo, useState } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAYS = ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"] as const;

type Props = {
  today: Temporal.PlainDate;
  selectedDate: Temporal.PlainDate;
  onSelectDate: (date: Temporal.PlainDate) => void;
};

export function MiniCalendar({ today, selectedDate, onSelectDate }: Props) {
  const [viewMonth, setViewMonth] = useState(() => selectedDate.with({ day: 1 }));
  const { year, month } = selectedDate;

  useEffect(() => {
    setViewMonth((current) =>
      current.year === year && current.month === month
        ? current
        : Temporal.PlainDate.from({ year, month, day: 1 }),
    );
  }, [year, month]);

  const cells = useMemo(() => {
    const first = viewMonth.with({ day: 1 });
    const leading = first.dayOfWeek - 1;
    const start = first.subtract({ days: leading });
    return Array.from({ length: 42 }, (_, index) => {
      const date = start.add({ days: index });
      return {
        date,
        key: date.toString(),
        inMonth: date.month === viewMonth.month,
      };
    });
  }, [viewMonth]);

  const monthLabel = viewMonth.toLocaleString("tr-TR", { month: "long", year: "numeric" });

  return (
    <section className="mini-cal" aria-label="Hızlı ay takvimi">
      <header className="mini-cal-head">
        <span className="mini-cal-title">{monthLabel}</span>
        <span className="mini-cal-nav">
          <button
            type="button"
            className="mini-cal-arrow"
            aria-label="Önceki ay"
            onClick={() => setViewMonth((m) => m.subtract({ months: 1 }))}
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mini-cal-arrow"
            aria-label="Sonraki ay"
            onClick={() => setViewMonth((m) => m.add({ months: 1 }))}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </span>
      </header>
      <ol className="mini-cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day) => (
          <li key={day}>{day}</li>
        ))}
      </ol>
      <ol className="mini-cal-grid">
        {cells.map(({ date, key, inMonth }) => {
          const isToday = date.equals(today);
          const isSelected = date.equals(selectedDate);
          return (
            <li key={key}>
              <button
                type="button"
                className="mini-cal-day"
                data-out={!inMonth ? "true" : undefined}
                data-today={isToday ? "true" : undefined}
                data-selected={isSelected ? "true" : undefined}
                aria-label={date.toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric" })}
                aria-pressed={isSelected}
                onClick={() => onSelectDate(date)}
              >
                {date.day}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
