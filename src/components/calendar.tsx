"use client";

import { useEffect, useState } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { CalendarEvent, Team, View } from "@/lib/contracts";
import { dateOf, instantOf, todayIn } from "@/lib/dates";
import { client, errorText } from "@/lib/client/api";
import { EventEditor } from "./event-editor";

const weekdays = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const monthFormat = { month: "long", year: "numeric" } as const;
const dayFormat = { day: "numeric", month: "long", weekday: "long" } as const;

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

export function Calendar({ teams, timeZone }: { teams: Team[]; timeZone: string }) {
  const [selectedDate, setSelectedDate] = useState(() => todayIn(timeZone));
  const [view, setView] = useState<View>("personal");
  const [teamId, setTeamId] = useState("");
  const [result, setResult] = useState<{ key: string; events: CalendarEvent[]; error: string }>();
  const [editor, setEditor] = useState<CalendarEvent | "new" | null>(null);
  const [revision, setRevision] = useState(0);
  const month = selectedDate.with({ day: 1 });
  const from = month.toString();
  const to = month.add({ months: 1 }).toString();
  const activeTeam = view === "team" && teams.some((team) => team.id === teamId) ? teamId : undefined;
  const queryKey = [from, to, view, activeTeam, timeZone, revision].join("|");
  const current = result?.key === queryKey ? result : undefined;
  const events = current?.events ?? [];
  const daily = eventsOnDay(events, selectedDate, timeZone);
  const offset = month.dayOfWeek - 1;
  const weekCount = Math.ceil((month.daysInMonth + offset) / 7);
  const today = todayIn(timeZone);
  const timeFormat = new Intl.DateTimeFormat("tr-TR", { timeZone, hour: "2-digit", minute: "2-digit" });
  const clock = (event: CalendarEvent) => event.all_day ? "Tüm gün" : timeFormat.format(new Date(event.starts_at));
  const scope = (event: CalendarEvent) => event.team_id ? event.team_name ?? "Ekip" : "Kişisel";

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

  return <section className="workspace-section">
    <header className="section-title between row">
      <h1>Takvimim</h1>
      <button className="primary" onClick={() => setEditor("new")}><Plus size={18} aria-hidden="true" />Etkinlik ekle</button>
    </header>
    {editor && <EventEditor
      key={editor === "new" ? "new" : editor.id + "-" + editor.version}
      event={editor === "new" ? undefined : editor} teams={teams} personal={view === "personal"}
      teamId={activeTeam} timeZone={timeZone} initialDate={selectedDate.toString()}
      onClose={() => setEditor(null)} onSaved={saved} onReload={(event) => {
        setEditor(event);
        setRevision((number) => number + 1);
      }}
    />}

    <div className="calendar-layout">
      <section className="calendar-panel" aria-label="Aylık takvim" aria-busy={!current}>
        <header className="calendar-toolbar row between">
          <div className="row month-navigation">
            <h2>{month.toLocaleString("tr-TR", monthFormat)}</h2>
            <div className="row calendar-stepper">
              <button className="icon-button" aria-label="Önceki ay" title="Önceki ay" onClick={() => setSelectedDate((value) => value.subtract({ months: 1 }))}><ChevronLeft size={18} aria-hidden="true" /></button>
              <button className="icon-button" aria-label="Sonraki ay" title="Sonraki ay" onClick={() => setSelectedDate((value) => value.add({ months: 1 }))}><ChevronRight size={18} aria-hidden="true" /></button>
            </div>
            <button className="today-button" onClick={() => setSelectedDate(today)}>Bugün</button>
          </div>
          <div className="view-switch" aria-label="Etkinlik görünümü" role="group">
            {([{ id: "personal", label: "Kişisel" }, { id: "all", label: "Tümü" }, { id: "team", label: "Ekip" }] as const)
              .map(({ id, label }) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
          </div>
          {view === "team" && teams.length > 1 && <label className="team-filter">Ekip
            <select value={activeTeam ?? ""} onChange={(event) => setTeamId(event.target.value)}>
              <option value="">Tüm ekipler</option>
              {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>}
        </header>

        {current?.error && <p role="alert" className="workspace-message error">{current.error} <button onClick={() => setRevision((number) => number + 1)}>Tekrar dene</button></p>}
        <div className="calendar-grid">
          {weekdays.map((day) => <span className="weekday" key={day}>{day}</span>)}
          {Array.from({ length: weekCount * 7 }, (_, index) => {
            const day = month.add({ days: index - offset });
            const inside = day.month === month.month;
            if (!inside) return <div key={day.toString()} className="calendar-day outside" aria-hidden="true"><span>{day.day}</span></div>;
            const records = eventsOnDay(events, day, timeZone);

            return <div key={day.toString()} className="calendar-day" data-selected={day.equals(selectedDate)}>
              <button className="day-select" type="button" aria-label={day.toLocaleString("tr-TR", dayFormat)}
                aria-pressed={day.equals(selectedDate)} aria-current={day.equals(today) ? "date" : undefined}
                onClick={() => setSelectedDate(day)}><time dateTime={day.toString()}>{day.day}</time></button>
              {records.slice(0, 2).map((event) => <button className="calendar-event" type="button" key={event.id}
                aria-label={event.title + " " + scope(event)} data-scope={event.team_id ? "team" : "personal"}
                onClick={() => { setSelectedDate(day); setEditor(event); }}><span>{event.title}</span></button>)}
              {records.length > 2 && <button className="more-events" type="button" onClick={() => setSelectedDate(day)}
                aria-label={day.day + " için " + records.length + " etkinliği göster"}>+{records.length - 2}</button>}
              {records.length > 0 && <button className="mobile-event-count" type="button" onClick={() => setSelectedDate(day)}
                aria-label={day.day + " için " + records.length + " etkinliği göster"}>{records.length}</button>}
            </div>;
          })}
        </div>
      </section>

      <aside className="agenda" aria-labelledby="agenda-date">
        <header className="agenda-header">
          <p className="muted">Günün ajandası</p>
          <h2 id="agenda-date">{selectedDate.toLocaleString("tr-TR", dayFormat)}</h2>
        </header>
        {!current && <p className="agenda-status muted" role="status">Etkinlikler yükleniyor…</p>}
        {current && !current.error && !daily.length && <div className="agenda-empty">
          <CalendarDays aria-hidden="true" size={24} />
          <p>{events.length ? "Bu gün için etkinlik yok" : "Bu ay için etkinlik yok"}</p>
          <button type="button" className="text-button" onClick={() => setEditor("new")}>Bu güne etkinlik ekle</button>
        </div>}
        {daily.length > 0 && <ul className="agenda-list">
          {daily.map((event) => <li key={event.id}>
            <button type="button" onClick={() => setEditor(event)} className="agenda-event" aria-label={event.title + " etkinliğini düzenle"}>
              <span className="agenda-time">{clock(event)}</span>
              <span className="agenda-title">{event.title}<small>{scope(event)}</small></span>
            </button>
          </li>)}
        </ul>}
      </aside>
    </div>
  </section>;
}
