"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { CheckCircle2, Circle, UserRound, UsersRound } from "lucide-react";
import type { CalendarEvent } from "@/lib/contracts";
import { instantOf } from "@/lib/dates";

const hours = Array.from({ length: 24 }, (_, hour) => hour);
const minutesPerDay = 24 * 60;
const minimumCardMinutes = 24;
const teamColors = ["teal", "blue", "rose", "amber"] as const;

export function calendarColor(teamId: string | null) {
  if (!teamId) return "violet";
  const hash = [...teamId].reduce((value, character) => Math.imul(value, 31) + character.charCodeAt(0), 0);
  return teamColors[(hash >>> 0) % teamColors.length];
}

export function eventsOnDay(events: CalendarEvent[], day: Temporal.PlainDate, timeZone: string) {
  const date = day.toString();
  const start = day.toZonedDateTime(timeZone).toInstant();
  const end = day.add({ days: 1 }).toZonedDateTime(timeZone).toInstant();
  return events.filter((event) => {
    if (event.all_day) return event.start_date <= date && date < event.end_date;
    return event.starts_at && event.ends_at && Temporal.Instant.compare(start, end) < 0
      && Temporal.Instant.compare(instantOf(event.starts_at), end) < 0
      && Temporal.Instant.compare(instantOf(event.ends_at), start) > 0;
  });
}

function wallMinute(instant: Temporal.Instant, zone: string) {
  const time = instant.toZonedDateTimeISO(zone);
  return time.hour * 60 + time.minute + time.second / 60;
}

function clock(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(Math.floor(minute % 60)).padStart(2, "0")}`;
}

type Placement = { event: CalendarEvent; start: number; end: number; top: number; bottom: number; lane: number; lanes: number };

function placeEvents(events: CalendarEvent[], day: Temporal.PlainDate, zone: string) {
  const dayStart = day.toZonedDateTime(zone).toInstant();
  const dayEnd = day.add({ days: 1 }).toZonedDateTime(zone).toInstant();
  const segments: Placement[] = events.flatMap((event) => {
    if (!event.starts_at || !event.ends_at) return [];
    const starts = instantOf(event.starts_at);
    const ends = instantOf(event.ends_at);
    const start = Temporal.Instant.compare(starts, dayStart) <= 0 ? 0 : wallMinute(starts, zone);
    const end = Temporal.Instant.compare(ends, dayEnd) >= 0 ? minutesPerDay : wallMinute(ends, zone);
    const top = Math.min(start, minutesPerDay - minimumCardMinutes);
    const bottom = Math.max(top + minimumCardMinutes, end);
    return [{ event, start, end, top, bottom, lane: 0, lanes: 1 }];
  }).sort((a, b) => a.top - b.top || b.bottom - a.bottom);

  // Consecutive overlaps share a width, with each lane reused when its last event ends.
  let group: Placement[] = [];
  let laneEnds: number[] = [];
  for (const segment of segments) {
    if (laneEnds.every((end) => end <= segment.top)) {
      for (const item of group) item.lanes = laneEnds.length;
      group = [];
      laneEnds = [];
    }
    const freeLane = laneEnds.findIndex((end) => end <= segment.top);
    segment.lane = freeLane < 0 ? laneEnds.length : freeLane;
    laneEnds[segment.lane] = segment.bottom;
    group.push(segment);
  }
  for (const item of group) item.lanes = laneEnds.length;
  return segments;
}

type Props = {
  days: Temporal.PlainDate[];
  today: Temporal.PlainDate;
  events: CalendarEvent[];
  timeZone: string;
  onCreate: (day: Temporal.PlainDate, hour: number) => void;
  onOpen: (event: CalendarEvent) => void;
  revealId?: string;
};

function EventCard({ event, range, style, short, multiline, onOpen }: {
  event: CalendarEvent;
  range?: string;
  style?: CSSProperties;
  short?: boolean;
  multiline?: boolean;
  onOpen: Props["onOpen"];
}) {
  const scope = event.team_id ? event.team_name ?? "Ekip" : "Kişisel";
  const Icon = event.is_task
    ? (event.completed_at ? CheckCircle2 : Circle)
    : (event.team_id ? UsersRound : UserRound);
  const description = `${scope} · ${range ?? "Tüm gün"}`;
  return (
    <button
      type="button"
      className="calendar-event"
      data-calendar-color={calendarColor(event.team_id)}
      data-event-id={event.id}
      data-completed={event.completed_at ? true : undefined}
      data-task={event.is_task ? true : undefined}
      data-timed={range ? "true" : undefined}
      data-short={short ? "true" : undefined}
      data-multiline={multiline ? "true" : undefined}
      style={style}
      aria-label={event.title + (event.is_task ? " yapılacağını düzenle" : " etkinliğini düzenle")}
      aria-description={description}
      title={`${event.title} · ${description}`}
      onClick={() => onOpen(event)}
    >
      <Icon aria-hidden="true" size={13} />
      <strong>{event.title}</strong>
      {range && !short && <small>{range}</small>}
    </button>
  );
}

export function CalendarGrid({ days, today, events, timeZone, onCreate, onOpen, revealId }: Props) {
  const grid = useRef<HTMLElement>(null);
  const firstHour = useRef<HTMLLIElement>(null);
  const [now, setNow] = useState(() => Temporal.Now.instant());
  const zonedNow = now.toZonedDateTimeISO(timeZone);
  const columns = days.map((day) => ({ day, events: eventsOnDay(events, day, timeZone) }));
  const reveal = revealId && events.some((event) => event.id === revealId) ? revealId : undefined;
  const nowMinutes = wallMinute(now, timeZone);

  useEffect(() => {
    const timer = setInterval(() => setNow(Temporal.Now.instant()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useLayoutEffect(() => {
    if (grid.current && firstHour.current) grid.current.scrollTop = 8 * firstHour.current.offsetHeight;
  }, [days.length]);

  useLayoutEffect(() => {
    if (reveal) {
      grid.current?.querySelector(`[data-event-id="${CSS.escape(reveal)}"]`)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [reveal]);

  return (
    <section
      className="calendar-scroll"
      aria-label="Saatli takvim"
      tabIndex={0}
      ref={grid}
      style={{ "--calendar-days": days.length } as CSSProperties}
    >
      <header className="calendar-grid-header calendar-columns">
        <p className="calendar-axis-label">Saat</p>
        {columns.map(({ day }) => (
          <p key={day.toString()} className="calendar-day-label" data-today={day.equals(today)}>
            <span className="calendar-weekday">{day.toLocaleString("tr-TR", { weekday: "short" })}</span>
            <time dateTime={day.toString()} aria-current={day.equals(today) ? "date" : undefined}>{day.day}</time>
          </p>
        ))}
        <p className="calendar-axis-label calendar-all-day-label">Tüm gün</p>
        {columns.map(({ day, events: records }) => (
          <section
            key={day.toString()}
            className="calendar-all-day"
            data-today={day.equals(today) ? "true" : undefined}
            aria-label={`${day.toLocaleString("tr-TR", { day: "numeric", month: "long" })}, tüm gün`}
          >
            {records.filter((event) => event.all_day).map((event) => (
              <EventCard key={event.id} event={event} onOpen={onOpen} />
            ))}
          </section>
        ))}
      </header>

      <section className="calendar-time-grid calendar-columns" aria-label="Saatli etkinlikler">
        <ol className="calendar-hour-labels" aria-hidden="true">
          {hours.map((hour) => (
            <li key={hour} ref={hour === 0 ? firstHour : undefined}>
              <span>{clock(hour * 60)}</span>
            </li>
          ))}
        </ol>
        {columns.map(({ day, events: records }) => (
          <section
            key={day.toString()}
            className="calendar-day-column"
            data-today={day.equals(today) ? "true" : undefined}
            aria-label={day.toLocaleString("tr-TR", { weekday: "long", day: "numeric", month: "long" })}
          >
            {hours.map((hour) => (
              <button
                key={hour}
                type="button"
                className="calendar-slot"
                tabIndex={-1}
                aria-label={`${day.toLocaleString("tr-TR", { day: "numeric", month: "long" })} ${clock(hour * 60)} için etkinlik ekle`}
                onClick={() => onCreate(day, hour)}
              />
            ))}
            {placeEvents(records, day, timeZone).map(({ event, start, end, top, bottom, lane, lanes }) => (
              <EventCard
                key={event.id}
                event={event}
                range={`${clock(start)} – ${clock(end)}`}
                short={bottom - top < 42}
                multiline={bottom - top >= 57}
                onOpen={onOpen}
                style={{
                  insetBlockStart: `${top / minutesPerDay * 100}%`,
                  blockSize: `calc(${(bottom - top) / minutesPerDay * 100}% - .25rem)`,
                  insetInlineStart: `${lane / lanes * 100}%`,
                  inlineSize: `calc(${100 / lanes}% - .375rem)`,
                }}
              />
            ))}
            {day.equals(zonedNow.toPlainDate()) && (
              <hr
                className="calendar-now"
                data-time={clock(nowMinutes)}
                aria-label={`Şu an ${clock(nowMinutes)}`}
                style={{ insetBlockStart: `${nowMinutes / minutesPerDay * 100}%` }}
              />
            )}
          </section>
        ))}
      </section>
    </section>
  );
}
