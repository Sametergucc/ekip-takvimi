"use client";

import { useEffect, useState } from "react";
import { Temporal } from "@js-temporal/polyfill";
import type { CalendarEvent, Team, View } from "@/lib/contracts";
import { dateOf, instantOf, todayIn } from "@/lib/dates";
import { client, errorText } from "@/lib/client/api";
import { EventEditor } from "./event-editor";

const weekdays = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

function eventsOnDay(events: CalendarEvent[], day: Temporal.PlainDate, timeZone: string) {
  const date = day.toString();
  const start = day.toZonedDateTime(timeZone).toInstant();
  const end = day.add({ days: 1 }).toZonedDateTime(timeZone).toInstant();
  return events.filter((event) => {
    if (event.all_day) return event.start_date <= date && date < event.end_date;
    return Temporal.Instant.compare(start, end) < 0
      && Temporal.Instant.compare(instantOf(event.starts_at), end) < 0
      && Temporal.Instant.compare(instantOf(event.ends_at), start) > 0;
  }).sort((a, b) => Number(b.all_day) - Number(a.all_day)
    || (a.starts_at && b.starts_at ? Temporal.Instant.compare(instantOf(a.starts_at), instantOf(b.starts_at)) : 0)
    || a.title.localeCompare(b.title, "tr"));
}

export function Calendar({ teams, personal, timeZone }: { teams: Team[]; personal: boolean; timeZone: string }) {
  const [month, setMonth] = useState(() => todayIn(timeZone).with({ day: 1 }));
  const [filter, setFilter] = useState<View>("all");
  const [teamId, setTeamId] = useState("");
  const [result, setResult] = useState<{ key: string; events: CalendarEvent[]; error: string }>();
  const [editor, setEditor] = useState<CalendarEvent | "new" | null>(null);
  const [revision, setRevision] = useState(0);
  const from = month.toString();
  const to = month.add({ months: 1 }).toString();
  const view = personal ? "personal" : filter;
  const activeTeam = view === "team" && teams.some((team) => team.id === teamId) ? teamId : undefined;
  const queryKey = [from, to, view, activeTeam, timeZone, revision].join("|");
  const current = result?.key === queryKey ? result : undefined;
  const events = current?.events ?? [];
  const offset = month.dayOfWeek - 1;
  const cells = Math.ceil((month.daysInMonth + offset) / 7) * 7;
  const today = todayIn(timeZone).toString();
  const timeFormat = new Intl.DateTimeFormat("tr-TR", { timeZone, hour: "2-digit", minute: "2-digit" });

  useEffect(() => {
    const controller = new AbortController();
    client.events({ from, to, view, team_id: activeTeam, time_zone: timeZone }, controller.signal)
      .then((records) => {
        if (!controller.signal.aborted) setResult({ key: queryKey, events: records, error: "" });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ key: queryKey, events: [], error: errorText(error) });
      });
    return () => controller.abort();
  }, [activeTeam, from, queryKey, timeZone, to, view]);

  function saved() {
    setEditor(null);
    setRevision((number) => number + 1);
  }

  return <section className="stack">
    <div className="row between">
      <h2>{personal ? "Kişisel Takvim" : "Büyük Takvim"}</h2>
      <button className="primary" onClick={() => setEditor("new")}>Etkinlik ekle</button>
    </div>
    {editor ? <EventEditor
      key={editor === "new" ? "new" : editor.id + "-" + editor.version}
      event={editor === "new" ? undefined : editor} teams={teams} personal={personal} teamId={activeTeam} timeZone={timeZone}
      initialDate={from <= today && today < to ? today : from}
      onClose={() => setEditor(null)} onSaved={saved} onReload={(event) => {
        setEditor(event);
        setRevision((number) => number + 1);
      }}
    /> : null}
    <div className="row between">
      <div className="row">
        <button onClick={() => setMonth(month.subtract({ months: 1 }))}>Önceki ay</button>
        <strong>{dateOf(from).toLocaleString("tr-TR", { month: "long", year: "numeric" })}</strong>
        <button onClick={() => setMonth(month.add({ months: 1 }))}>Sonraki ay</button>
      </div>
      {personal ? null : <div className="row">
        <label>Göster<select value={filter} onChange={(event) => setFilter(event.target.value as View)}>
          <option value="all">Tümü</option><option value="personal">Kişisel</option><option value="team">Ekip</option>
        </select></label>
        {filter === "team" ? <label>Ekip<select value={activeTeam ?? ""} onChange={(event) => setTeamId(event.target.value)}>
          <option value="">Tüm ekipler</option>
          {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select></label> : null}
      </div>}
    </div>
    {!current ? <p role="status">Takvim yükleniyor…</p> : null}
    {current?.error ? <p role="alert" className="error">{current.error} <button onClick={() => setRevision((number) => number + 1)}>Tekrar dene</button></p> : null}
    {current && !current.error && !events.length ? <p className="muted">Bu ay için etkinlik yok.</p> : null}
    <div className="calendar-scroll" tabIndex={0} aria-label="Aylık takvim">
      <div className="calendar">
        {weekdays.map((day) => <span className="weekday" key={day}>{day}</span>)}
        {Array.from({ length: cells }, (_, index) => {
          const dayNumber = index - offset + 1;
          if (dayNumber < 1 || dayNumber > month.daysInMonth) return <div key={index} className="day empty" aria-hidden="true" />;
          const day = month.with({ day: dayNumber });
          return <div key={index} className={"day" + (day.toString() === today ? " today" : "")}>
            <time className="day-number" dateTime={day.toString()}>{dayNumber}</time>
            {eventsOnDay(events, day, timeZone).map((event) => <button
              type="button" className="event" key={event.id} data-scope={event.team_id ? "team" : "personal"}
              onClick={() => setEditor(event)}
            >
              {event.all_day ? "" : timeFormat.format(new Date(event.starts_at)) + " "}{event.title}
              <small>{event.team_id ? event.team_name : "Kişisel"}</small>
            </button>)}
          </div>;
        })}
      </div>
    </div>
  </section>;
}
