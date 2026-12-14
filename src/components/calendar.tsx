"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Temporal } from "@js-temporal/polyfill";
import { ChevronLeft, ChevronRight, Globe2, Plus } from "lucide-react";
import type { CalendarEvent, Team, View } from "@/lib/contracts";
import { dateOf, todayIn } from "@/lib/dates";
import { client, errorText } from "@/lib/client/api";
import { CalendarGrid, eventsOnDay } from "./calendar-grid";
import { EventEditor } from "./event-editor";
import { PinnedCalendar } from "./pinned-calendar";

type Period = "workweek" | "week" | "day";
type Editor = CalendarEvent | { date: Temporal.PlainDate; hour: number };

const rangeFormat = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const periodDays = { day: 1, workweek: 5, week: 7 } as const;

function dateRangeLabel(start: Temporal.PlainDate, end: Temporal.PlainDate) {
  return rangeFormat.formatRange(start.toZonedDateTime("UTC").epochMilliseconds, end.toZonedDateTime("UTC").epochMilliseconds);
}

export function Calendar({ teams, timeZone, view, teamId, search, notes }: {
  teams: Team[]; timeZone: string; view: View; teamId?: string; search: string; notes: boolean;
}) {
  const [selectedDate, setSelectedDate] = useState(() => todayIn(timeZone));
  const [period, setPeriod] = useState<Period>(() => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 55rem)").matches) return "day";
    return todayIn(timeZone).dayOfWeek > 5 ? "week" : "workweek";
  });
  const [result, setResult] = useState<{ key: string; events: CalendarEvent[]; error: string }>();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [revision, setRevision] = useState(0);
  const selectDay = useCallback((date: string) => {
    setSelectedDate((selected) => selected.toString() === date ? selected : dateOf(date));
  }, []);

  const today = todayIn(timeZone);
  const start = period === "day" ? selectedDate : selectedDate.subtract({ days: selectedDate.dayOfWeek - 1 });
  const days = Array.from({ length: periodDays[period] }, (_, index) => start.add({ days: index }));
  const month = selectedDate.with({ day: 1 });
  const from = (notes ? month : start).toString();
  const to = (notes ? month.add({ months: 1 }) : start.add({ days: days.length })).toString();
  const queryView = notes ? "personal" : view;
  const queryTeam = queryView === "team" ? teamId : undefined;
  const queryKey = [from, to, queryView, queryTeam, timeZone, revision].join("|");
  const current = result?.key === queryKey ? result : undefined;
  const events = current?.events ?? [];
  const term = search.trim().toLocaleLowerCase("tr-TR");
  const visibleEvents = term ? events.filter((event) => [event.title, event.description, event.location, event.team_name]
    .some((value) => value?.toLocaleLowerCase("tr-TR").includes(term))) : events;

  useEffect(() => {
    const controller = new AbortController();
    client.events({ from, to, view: queryView, team_id: queryTeam, time_zone: timeZone }, controller.signal)
      .then((records) => {
        if (!controller.signal.aborted) setResult({ key: queryKey, events: records, error: "" });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ key: queryKey, events: [], error: errorText(error) });
      });
    return () => controller.abort();
  }, [from, queryKey, queryTeam, queryView, timeZone, to]);

  function refreshEvents() {
    setRevision((number) => number + 1);
  }

  const error = current?.error ? <p className="workspace-message error calendar-feedback" role="alert">
    {current.error} <button type="button" className="text-button" onClick={refreshEvents}>Tekrar dene</button>
  </p> : null;

  if (notes) {
    const eventCounts: Record<string, number> = {};
    if (events.length) {
      for (let day = 1; day <= month.daysInMonth; day++) {
        const date = month.with({ day });
        eventCounts[date.toString()] = eventsOnDay(events, date, timeZone).length;
      }
    }
    return <section className="workspace-section notes-section">
      <header className="section-title"><Heading level={1}>Notlarım</Heading></header>
      {error}
      <PinnedCalendar today={today} eventCounts={eventCounts} onDayChange={selectDay} />
    </section>;
  }

  const editorEvent = editor && "id" in editor ? editor : undefined;
  const draft = editor && "date" in editor ? editor : undefined;
  const selectedDay = days.some((day) => day.equals(selectedDate)) ? selectedDate : start;
  const zoneName = timeZone === "Europe/Istanbul" ? "İstanbul" : timeZone.split("/").at(-1)?.replaceAll("_", " ");
  const offset = Temporal.Now.zonedDateTimeISO(timeZone).offset;
  const calendarName = view === "all" ? "Tüm takvimler" : view === "team" ? teams.find((team) => team.id === queryTeam)?.name ?? "Ekip takvimleri" : "Kişisel takvim";

  function move(direction: -1 | 1) {
    setSelectedDate((date) => date.add({ days: direction * (period === "day" ? 1 : 7) }));
  }

  function goToToday() {
    if (period === "workweek" && today.dayOfWeek > 5) setPeriod("week");
    setSelectedDate(today);
  }

  return <section className="calendar-screen" aria-labelledby="calendar-title">
    <header className="calendar-heading">
      <section className="calendar-heading-copy">
        <Heading level={1} id="calendar-title">Takvimim</Heading>
        <p>{calendarName}</p>
      </section>
      <Button label="Etkinlik ekle" variant="primary" icon={<Plus size={17} aria-hidden="true" />}
        onClick={() => setEditor({ date: selectedDay, hour: 9 })} />
    </header>
    <section className="calendar-toolbar" aria-label="Takvim araçları">
      <section className="calendar-date-controls" aria-label="Tarih seçimi">
        <Button label="Bugün" size="sm" onClick={goToToday} />
        <Button label="Önceki dönem" size="sm" variant="ghost" isIconOnly icon={<ChevronLeft size={17} aria-hidden="true" />} onClick={() => move(-1)} />
        <Button label="Sonraki dönem" size="sm" variant="ghost" isIconOnly icon={<ChevronRight size={17} aria-hidden="true" />} onClick={() => move(1)} />
        <h2 aria-live="polite">{dateRangeLabel(start, days[days.length - 1])}</h2>
      </section>
      <section className="calendar-display-controls" aria-label="Görünüm seçenekleri">
        <p className="calendar-zone" title={timeZone}><Globe2 size={15} aria-hidden="true" />{zoneName} <small>UTC{offset}</small></p>
        <select aria-label="Takvim görünümü" value={period} onChange={(event) => setPeriod(event.target.value as Period)}>
          <option value="workweek">İş haftası</option>
          <option value="week">Hafta</option>
          <option value="day">Gün</option>
        </select>
      </section>
    </section>
    {editor && <EventEditor key={editorEvent ? editorEvent.id + "-" + editorEvent.version : "new"}
      event={editorEvent} teams={teams} personal={view === "personal"}
      teamId={queryTeam ?? (view === "team" ? teams[0]?.id : undefined)} timeZone={timeZone}
      initialDate={draft?.date.toString()} initialHour={draft?.hour}
      onClose={() => setEditor(null)} onSaved={() => { setEditor(null); refreshEvents(); }}
      onReload={(event) => { setEditor(event); refreshEvents(); }} />}
    {error}
    {!current && <p className="calendar-feedback" role="status">Etkinlikler yükleniyor…</p>}
    {current && !current.error && !visibleEvents.length && <p className="calendar-feedback" role="status">
      {term ? "Bu görünümde aramana uyan etkinlik yok." : "Bu tarih aralığında etkinlik yok."}
    </p>}
    <CalendarGrid days={days} today={today} events={visibleEvents} timeZone={timeZone} onOpen={setEditor}
      onCreate={(date, hour) => setEditor({ date, hour })} />
  </section>;
}
