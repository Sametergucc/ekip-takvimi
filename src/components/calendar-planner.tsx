"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { CalendarClock, CheckSquare, ChevronRight, Clock, Plus } from "lucide-react";
import type { Temporal } from "@js-temporal/polyfill";
import type { CalendarEvent } from "@/lib/contracts";
import { dateOf, instantOf } from "@/lib/dates";
import { errorText } from "@/lib/client/api";
import { calendarColor } from "./calendar-grid";

export type Result = { key: string; events: CalendarEvent[]; error: string };

const COMPACT_WEEKDAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"] as const;

export function useRecords(key: string, load: (signal: AbortSignal) => Promise<CalendarEvent[]>) {
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((events) => { if (!controller.signal.aborted) setResult({ key, events, error: "" }); })
      .catch((failure) => { if (!controller.signal.aborted) setResult({ key, events: [], error: errorText(failure) }); });
    return () => controller.abort();
  }, [key, load]);

  function replace(event: CalendarEvent) {
    setResult((current) => current && ({
      ...current, events: current.events.map((previous) => previous.id === event.id ? { ...event, team_name: previous.team_name } : previous),
    }));
  }

  return { current: result?.key === key ? result : undefined, replace };
}

export function entryScope(event: CalendarEvent) {
  return event.team_id ? event.team_name ?? "Ekip" : "Kişisel";
}

export function eventDate(event: CalendarEvent, timeZone: string) {
  if (event.all_day) return dateOf(event.start_date);
  return event.starts_at ? instantOf(event.starts_at).toZonedDateTimeISO(timeZone).toPlainDate() : null;
}

export function CompactMonth({ month, selected, today, counts, onSelect }: {
  month: Temporal.PlainDate;
  selected: Temporal.PlainDate;
  today: Temporal.PlainDate;
  counts: Readonly<Record<string, number>>;
  onSelect: (date: Temporal.PlainDate) => void;
}) {
  const first = month.with({ day: 1 });
  const start = first.subtract({ days: first.dayOfWeek - 1 });
  const weeks = Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => start.add({ days: week * 7 + day })),
  );

  return (
    <section className="compact-month" aria-label="Aylık takvim">
      <table>
        <thead>
          <tr>
            {COMPACT_WEEKDAYS.map((day) => (
              <th key={day} scope="col">{day}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].toString()}>
              {week.map((date) => {
                const key = date.toString();
                const count = counts[key] ?? 0;
                const outside = date.month !== month.month;
                return (
                  <td key={key}>
                    <button
                      type="button"
                      data-outside={outside ? "true" : undefined}
                      aria-current={date.equals(today) ? "date" : undefined}
                      aria-pressed={date.equals(selected)}
                      aria-label={date.toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric" })}
                      onClick={() => onSelect(date)}
                    >
                      <span>{date.day}</span>
                      {count > 0 ? <span className="compact-day-count" aria-hidden="true">{count}</span> : null}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function EventRows({ events, clock, pending, onEdit, onToggle }: {
  events: CalendarEvent[];
  clock: (event: CalendarEvent) => string;
  pending: ReadonlyMap<string, boolean>;
  onEdit: (event: CalendarEvent) => void;
  onToggle: (event: CalendarEvent, completed: boolean) => void;
}) {
  if (!events.length) return null;
  return (
    <ul className="agenda-list">
      {events.map((event) => {
        const completed = pending.get(event.id) ?? Boolean(event.completed_at);
        const color = calendarColor(event.team_id);
        return (
          <li
            key={event.id}
            className="planner-entry"
            data-event-id={event.id}
            data-completed={completed ? true : undefined}
            data-calendar-color={color}
          >
            {event.is_task ? (
              <label className="task-toggle">
                <input
                  type="checkbox"
                  checked={completed}
                  disabled={pending.has(event.id)}
                  aria-label={event.title + " tamamlandı"}
                  onChange={(change) => onToggle(event, change.target.checked)}
                />
              </label>
            ) : (
              <span className="entry-dot" aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={() => onEdit(event)}
              className="planner-entry-button"
              aria-label={event.is_task ? `${event.title} yapılacağını düzenle` : `${event.title} etkinliğini düzenle`}
            >
              <Text className="agenda-title" type="inherit">
                <Text type="inherit" className="agenda-title-text">{event.title}</Text>
                <small>{entryScope(event)} · <span className="agenda-time">{clock(event)}</span></small>
              </Text>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

type RowActions = Omit<ComponentProps<typeof EventRows>, "events">;

export function MobileAgenda({ days, today, eventsOn, rowProps, revealId, onDay }: {
  days: Temporal.PlainDate[];
  today: Temporal.PlainDate;
  eventsOn: (day: Temporal.PlainDate) => CalendarEvent[];
  rowProps: RowActions;
  revealId?: string;
  onDay: (day: Temporal.PlainDate) => void;
}) {
  const list = useRef<HTMLElement>(null);
  const week = days.length > 1;

  useLayoutEffect(() => {
    if (revealId) {
      list.current?.querySelector(`[data-event-id="${CSS.escape(revealId)}"]`)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [revealId]);

  return (
    <section className="calendar-mobile-agenda" ref={list} aria-label={week ? "Haftanın ajandası" : "Günün ajandası"}>
      {days.map((day) => {
        const records = eventsOn(day);
        const label = day.toLocaleString("tr-TR", { weekday: "long", day: "numeric", month: "long" });
        return (
          <section key={day.toString()} className="mobile-agenda-day" aria-label={week ? label : undefined}>
            {week ? (
              <button
                type="button"
                className="mobile-agenda-date"
                onClick={() => onDay(day)}
                aria-current={day.equals(today) ? "date" : undefined}
              >
                <time dateTime={day.toString()}>{label}</time>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            ) : null}
            <EventRows events={records} {...rowProps} />
            {!records.length ? <p className="muted mobile-agenda-empty">Etkinlik yok.</p> : null}
          </section>
        );
      })}
    </section>
  );
}

export function RecordsStatus({ result, loading, onRetry }: { result?: Result; loading: string; onRetry: () => void }) {
  if (!result) return <p className="agenda-status muted" role="status">{loading}</p>;
  if (!result.error) return null;
  return (
    <p className="workspace-message error" role="alert">
      {result.error}{" "}
      <button type="button" onClick={onRetry}>Tekrar dene</button>
    </p>
  );
}

export function PlannerSidebar({ today, tasks, queue, rowProps, onRetry, onAddTask, onAddPlan, onPlan }: {
  today?: Result;
  tasks: CalendarEvent[];
  queue?: Result;
  rowProps: RowActions;
  onRetry: () => void;
  onAddTask: () => void;
  onAddPlan: () => void;
  onPlan: (item: CalendarEvent) => void;
}) {
  const completed = tasks.filter((event) => rowProps.pending.get(event.id) ?? Boolean(event.completed_at)).length;
  const allDone = tasks.length > 0 && completed === tasks.length;

  return (
    <aside className="planning-sidebar" aria-label="Yapılacaklar ve planlar">
      <section className="planner-section today-panel" aria-labelledby="today-tasks">
        <header className="agenda-header planner-panel-head">
          <section className="planner-head-meta">
            <h2 id="today-tasks">
              <CheckSquare size={15} aria-hidden="true" />
              Bugünün yapılacakları
            </h2>
            {tasks.length ? <p className="muted">{completed}/{tasks.length} tamamlandı</p> : null}
          </section>
          <button type="button" className="chip-button" aria-label="Yapılacak ekle" onClick={onAddTask}>
            <Plus size={14} aria-hidden="true" />Ekle
          </button>
        </header>

        {tasks.length > 0 ? (
          <section className="task-progress-wrap">
            <ProgressBar
              label="Bugünün tamamlanma oranı"
              isLabelHidden
              value={completed}
              max={tasks.length}
              variant={allDone ? "success" : "accent"}
            />
          </section>
        ) : null}

        <RecordsStatus result={today} loading="Yapılacaklar yükleniyor…" onRetry={onRetry} />
        {today && !today.error && !tasks.length ? (
          <p className="planning-empty muted">Bugün için yapılacak yok.</p>
        ) : null}
        <EventRows events={tasks} {...rowProps} />
      </section>

      <section className="planner-section queue-panel" aria-labelledby="planning-queue">
        <header className="agenda-header planner-panel-head">
          <section className="planner-head-meta">
            <h2 id="planning-queue">
              <CalendarClock size={15} aria-hidden="true" />
              Planlanacaklar
            </h2>
            {queue?.events.length ? <p className="muted">{queue.events.length} kayıt sırada</p> : null}
          </section>
          <button type="button" className="chip-button" aria-label="Sıraya ekle" onClick={onAddPlan}>
            <Plus size={14} aria-hidden="true" />Ekle
          </button>
        </header>

        <RecordsStatus result={queue} loading="Planlar yükleniyor…" onRetry={onRetry} />
        {queue && !queue.error && !queue.events.length ? (
          <p className="planning-empty muted">Tarihi belirlenecek etkinlik veya yapılacak yok.</p>
        ) : null}
        {queue?.events.length ? (
          <ol className="planning-list">
            {queue.events.map((item) => (
              <li key={item.id} data-calendar-color={calendarColor(item.team_id)}>
                <button
                  type="button"
                  className="queue-item"
                  aria-label={`${item.title} için saat planla`}
                  onClick={() => onPlan(item)}
                >
                  <span className="queue-item-body">
                    <span className="queue-item-title">
                      <span className="calendar-dot" aria-hidden="true" />
                      <Text type="inherit">{item.title}</Text>
                    </span>
                    <small className="queue-item-meta">
                      <span>{entryScope(item)}</span>
                      <span className="queue-duration">
                        <Clock size={11} aria-hidden="true" />
                        {item.planning_minutes} dk
                      </span>
                    </small>
                  </span>
                  <span className="queue-cta">Planla</span>
                </button>
              </li>
            ))}
          </ol>
        ) : null}
      </section>
    </aside>
  );
}
