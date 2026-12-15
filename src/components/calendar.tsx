"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { Temporal } from "@js-temporal/polyfill";
import { ChevronDown, ChevronLeft, ChevronRight, PanelRightClose, PanelRightOpen, Plus } from "lucide-react";
import type { CalendarEvent, Team, View } from "@/lib/contracts";
import { dateOf, todayIn } from "@/lib/dates";
import { client, errorText } from "@/lib/client/api";
import { CalendarGrid, eventsOnDay } from "./calendar-grid";
import { EventRows, MobileAgenda, PlannerSidebar, RecordsStatus, eventDate, useRecords } from "./calendar-planner";
import { EventEditor } from "./event-editor";
import { PhoneMonth, monthWindow } from "./phone-month";
import { PinnedCalendar } from "./pinned-calendar";
import { LiveClockPill } from "./ui/live-clock-pill";

type Period = "workweek" | "week" | "day" | "month";
type Editor = { date: Temporal.PlainDate; hour?: number; item?: CalendarEvent; task?: boolean; queue?: boolean };

const rangeFormat = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const periodDays = { day: 1, workweek: 5, week: 7 } as const;
const dayFormat = { day: "numeric", month: "long", weekday: "long" } as const;

function dateRangeLabel(start: Temporal.PlainDate, end: Temporal.PlainDate) {
  return rangeFormat.formatRange(start.toZonedDateTime("UTC").epochMilliseconds, end.toZonedDateTime("UTC").epochMilliseconds);
}

function countMonth(events: CalendarEvent[], month: Temporal.PlainDate, timeZone: string) {
  const counts: Record<string, number> = {};
  for (let day = 1; day <= month.daysInMonth; day++) {
    const date = month.with({ day });
    counts[date.toString()] = eventsOnDay(events, date, timeZone).length;
  }
  return counts;
}

function matchesSearch(event: CalendarEvent, term: string) {
  return !term || [event.title, event.description, event.location, event.team_name]
    .some((value) => value?.toLocaleLowerCase("tr-TR").includes(term));
}

export function CalendarNotes({ timeZone }: { timeZone: string }) {
  const today = todayIn(timeZone);
  const [day, setDay] = useState(today.toString());
  const [revision, setRevision] = useState(0);
  const month = dateOf(day).with({ day: 1 });
  const from = month.toString();
  const to = month.add({ months: 1 }).toString();
  const load = useCallback((signal: AbortSignal) => client.events({ from, to, view: "personal", time_zone: timeZone }, signal), [from, to, timeZone]);
  const { current } = useRecords(`${from}/${revision}`, load);
  return (
    <section className="workspace-section notes-section">
      <header className="section-title section-intro">
        <Heading level={1}>Notlarım</Heading>
        <p className="muted">Günlere renkli yapışkan notlar sabitle, ay yapraklarını koparıp ilerle.</p>
      </header>
      {current?.error ? <RecordsStatus result={current} loading="" onRetry={() => setRevision((value) => value + 1)} /> : null}
      <section className="notes-stage">
        <PinnedCalendar today={today} eventCounts={countMonth(current?.events ?? [], month, timeZone)} onDayChange={setDay} />
      </section>
    </section>
  );
}

export function Calendar({
  teams,
  timeZone,
  view,
  teamId,
  search,
  externalDate,
  onDateChange,
  scopeControl,
  onReveal,
  onSearch,
  mobileNavigation,
}: {
  teams: Team[];
  timeZone: string;
  view: View;
  teamId?: string;
  search: string;
  externalDate?: string | null;
  onDateChange?: (date: Temporal.PlainDate) => void;
  scopeControl: ReactNode;
  onReveal: (filters: { scope: boolean; search: boolean }) => void;
  onSearch: (text: string) => void;
  mobileNavigation: (close: () => void) => ReactNode;
}) {
  const phone = useMediaQuery("(max-width: 55rem)");
  const [todayKey, setTodayKey] = useState(() => todayIn(timeZone).toString());
  const [selectedDate, setSelectedDate] = useState(() => dateOf(externalDate ?? todayKey));
  const [paperStart, setPaperStart] = useState(() => ({ date: selectedDate, revision: 0 }));
  const [period, setPeriod] = useState<Period>(() => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 55rem)").matches) return "month";
    return selectedDate.dayOfWeek > 5 ? "week" : "workweek";
  });
  const [plannerOpen, setPlannerOpen] = useState(true);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [mobileTimeline, setMobileTimeline] = useState(false);
  const phoneMonth = phone && period === "month";
  const showMobileAgenda = phone && (period !== "day" || !mobileTimeline);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [revealId, setRevealId] = useState<string>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const selectDay = useCallback((date: string) => {
    const parsed = dateOf(date);
    setSelectedDate((selected) => selected.toString() === date ? selected : parsed);
    onDateChange?.(parsed);
  }, [onDateChange]);

  useEffect(() => {
    if (!externalDate || externalDate === selectedDate.toString()) return;
    const nextDate = dateOf(externalDate);
    setSelectedDate(nextDate);
    setRevealId(undefined);
    if (period === "workweek" && nextDate.dayOfWeek > 5) setPeriod("week");
    if (period === "month") setPaperStart(({ revision }) => ({ date: nextDate, revision: revision + 1 }));
  }, [externalDate, period, selectedDate]);

  const today = dateOf(todayKey);
  const todayEnd = today.add({ days: 1 }).toString();
  const month = selectedDate.with({ day: 1 });
  const weekStart = selectedDate.subtract({ days: selectedDate.dayOfWeek - 1 });
  const start = period === "day" ? selectedDate : weekStart;
  const days = period === "month" ? [] : Array.from({ length: periodDays[period] }, (_, index) => start.add({ days: index }));
  const mobileWindow = phoneMonth ? monthWindow(month) : null;
  const from = (mobileWindow?.start ?? (period === "month" ? month : start)).toString();
  const to = (mobileWindow?.end ?? (period === "month" ? month.add({ months: 1 }) : start.add({ days: days.length }))).toString();
  const queryTeam = view === "team" ? teamId : undefined;

  const loadEvents = useCallback((signal: AbortSignal) => client.events({
    from, to, view, team_id: queryTeam, time_zone: timeZone,
  }, signal), [from, queryTeam, timeZone, to, view]);
  const loadToday = useCallback((signal: AbortSignal) => client.events({ from: todayKey, to: todayEnd, view: "all", time_zone: timeZone }, signal), [todayKey, todayEnd, timeZone]);

  const calendar = useRecords([from, to, view, queryTeam, timeZone, revision].join("|"), loadEvents);
  const checklist = useRecords([todayKey, timeZone, revision].join("|"), loadToday);
  const queue = useRecords(String(revision), client.queue).current;

  const term = search.trim().toLocaleLowerCase("tr-TR");
  const events = calendar.current?.events;
  const visibleEvents = useMemo(() => (events ?? []).filter((event) => matchesSearch(event, term)), [events, term]);
  const monthCounts = period === "month" && !phoneMonth ? countMonth(visibleEvents, month, timeZone) : {};
  const sortedDay = useCallback((events: CalendarEvent[], day: Temporal.PlainDate) => eventsOnDay(events, day, timeZone)
    .sort((a, b) => Number(b.all_day) - Number(a.all_day) || Date.parse(a.starts_at ?? "") - Date.parse(b.starts_at ?? "") || a.title.localeCompare(b.title, "tr")), [timeZone]);
  const visibleOn = useCallback((day: Temporal.PlainDate) => sortedDay(visibleEvents, day), [sortedDay, visibleEvents]);
  const todayTasks = sortedDay(checklist.current?.events ?? [], today).filter((event) => event.is_task);
  const daily = period === "month" ? sortedDay(visibleEvents, selectedDate).filter((event) => !selectedDate.equals(today) || !event.is_task) : [];
  const timeFormat = new Intl.DateTimeFormat("tr-TR", { timeZone, hour: "2-digit", minute: "2-digit" });
  const clock = (event: CalendarEvent) => event.starts_at && event.ends_at
    ? `${timeFormat.format(new Date(event.starts_at))}–${timeFormat.format(new Date(event.ends_at))}` : "Tüm gün";

  useEffect(() => {
    const timer = window.setInterval(() => setTodayKey(todayIn(timeZone).toString()), 60_000);
    return () => window.clearInterval(timer);
  }, [timeZone]);

  const navigate = useCallback((date: Temporal.PlainDate, next = period) => {
    setSelectedDate(date);
    onDateChange?.(date);
    setPeriod(next);
    if (next === "month") setPaperStart(({ revision }) => ({ date, revision: revision + 1 }));
  }, [onDateChange, period]);

  const move = useCallback((direction: -1 | 1) => {
    setRevealId(undefined);
    const step = period === "month" ? { months: direction } : { days: direction * (period === "day" ? 1 : 7) };
    navigate(selectedDate.add(step));
  }, [navigate, period, selectedDate]);

  const selectedDay = period === "month" || days.some((date) => date.equals(selectedDate)) ? selectedDate : start;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (editor || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (event.key === "t" || event.key === "T") {
        setRevealId(undefined);
        navigate(today, period === "workweek" && today.dayOfWeek > 5 ? "week" : period);
      } else if (event.key === "[") {
        move(-1);
      } else if (event.key === "]") {
        move(1);
      } else if (event.key === "n" || event.key === "N") {
        event.preventDefault();
        setNotice("");
        setRevealId(undefined);
        setEditor({ date: selectedDay, hour: 9 });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editor, move, navigate, period, selectedDay, today]);

  function refresh() { setRevision((value) => value + 1); }

  function saved(event?: CalendarEvent) {
    if (event) {
      const date = eventDate(event, timeZone);
      const previous = editor?.item ? eventDate(editor.item, timeZone) : null;
      if (date) {
        if (editor?.item?.planning_minutes) navigate(date, "day");
        else if (!previous || !date.equals(previous)) {
          const next = period === "workweek" && date.dayOfWeek > 5 ? "week" : period;
          if (!date.equals(selectedDate) || next !== period) navigate(date, next);
        }
        const teamName = teams.find((team) => team.id === event.team_id)?.name;
        onReveal({
          scope: (view === "personal" && Boolean(event.team_id)) ||
            (view === "team" && (!event.team_id || Boolean(queryTeam && event.team_id !== queryTeam))),
          search: !matchesSearch({ ...event, team_name: teamName }, term),
        });
        setRevealId(event.id);
      }
      setNotice(date ? event.is_task ? "Yapılacak kaydedildi." : "Etkinlik kaydedildi." : "Planlama sırasına kaydedildi.");
    }
    setEditor(null);
    refresh();
  }

  async function toggleTask(event: CalendarEvent, completed: boolean) {
    setError("");
    setPending((current) => new Map(current).set(event.id, completed));
    try {
      const updated = await client.completeTask(event.id, event.version, completed);
      checklist.replace(updated);
      calendar.replace(updated);
    } catch (failure) {
      setError(errorText(failure));
      refresh();
    } finally {
      setPending((current) => {
        const next = new Map(current);
        next.delete(event.id);
        return next;
      });
    }
  }

  function openEditor(entry: Editor) {
    setNotice("");
    setRevealId(undefined);
    setEditor(entry);
  }

  const edit = (item: CalendarEvent) => openEditor({ date: selectedDate, item });
  const add = (date: Temporal.PlainDate, hour = 9) => openEditor({ date, hour });
  const rowProps = { clock, pending, onEdit: edit, onToggle: toggleTask };
  const calendarName = view === "all" ? "Tüm takvimler" : view === "team" ? teams.find((team) => team.id === queryTeam)?.name ?? "Ekip takvimleri" : "Kişisel takvim";
  const scopeBadgeVariant = view === "personal" ? "purple" : view === "team" ? "teal" : "neutral";
  const pendingCount = todayTasks.filter((t) => !(pending.get(t.id) ?? Boolean(t.completed_at))).length + (queue?.events.length ?? 0);

  const periodControl = <span className="select-shell">
    <select aria-label="Takvim görünümü" value={period} onChange={(event) => {
      setRevealId(undefined);
      const next = event.target.value as Period;
      navigate(next === "workweek" && selectedDate.dayOfWeek > 5 ? weekStart : selectedDate, next);
    }}>
      <option value="workweek">İş haftası</option>
      <option value="week">Hafta</option>
      <option value="day">Gün</option>
      <option value="month">Ay</option>
    </select>
    <ChevronDown className="select-chevron" size={14} aria-hidden="true" />
  </span>;

  const editorDialog = editor && <EventEditor
    key={editor.item ? editor.item.id + "-" + editor.item.version : "new"}
    event={editor.item}
    teams={teams}
    personal={view === "personal" && !editor.task && !editor.queue}
    teamId={queryTeam ?? (view === "team" ? teams[0]?.id : undefined)}
    timeZone={timeZone}
    initialDate={editor.date.toString()}
    initialHour={editor.hour}
    initialQueue={editor.queue}
    initialTask={editor.task}
    onClose={() => setEditor(null)}
    onSaved={saved}
    onReload={(item) => { setEditor({ ...editor, item }); refresh(); }}
  />;

  function planner(close?: () => void) {
    return <PlannerSidebar today={checklist.current} tasks={todayTasks} queue={queue}
      rowProps={{ ...rowProps, onEdit: (event) => { close?.(); edit(event); } }} onRetry={refresh}
      onAddTask={() => { close?.(); openEditor({ date: today, task: true }); }}
      onAddPlan={() => { close?.(); openEditor({ date: today, queue: true }); }}
      onPlan={(item) => { close?.(); openEditor({ date: today, item, queue: true }); }} />;
  }

  if (phoneMonth) return <>
    <PhoneMonth selected={selectedDate} today={today} calendarName={calendarName} search={search}
      loading={!calendar.current} error={error || calendar.current?.error} notice={notice}
      eventsOn={visibleOn} rowActions={rowProps}
      controls={<>{scopeControl}{periodControl}</>} navigation={mobileNavigation} planning={planner}
      onSearch={onSearch} onSelect={(date) => navigate(date)} onAdd={add} onRetry={() => { setError(""); refresh(); }} />
    {editorDialog}
  </>;

  return (
    <section className="calendar-screen" aria-labelledby="calendar-title">
      <header className="calendar-heading">
        <section className="calendar-heading-copy">
          <Heading level={1} id="calendar-title">Takvimim</Heading>
          <Badge variant={scopeBadgeVariant} label={calendarName} />
        </section>
        <section className="calendar-heading-actions">
          <Button label="Etkinlik ekle" variant="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => add(selectedDay)} />
        </section>
      </header>

      <section className="calendar-toolbar" aria-label="Takvim araçları">
        <section className="calendar-date-controls" aria-label="Tarih seçimi">
          <span className="date-nav-group">
            <Button label="Önceki dönem" size="sm" variant="ghost" isIconOnly icon={<ChevronLeft size={16} aria-hidden="true" />} onClick={() => move(-1)} />
            <Button
              label="Bugün"
              size="sm"
              variant="ghost"
              onClick={() => {
                setRevealId(undefined);
                navigate(today, period === "workweek" && today.dayOfWeek > 5 ? "week" : period);
              }}
            />
            <Button label="Sonraki dönem" size="sm" variant="ghost" isIconOnly icon={<ChevronRight size={16} aria-hidden="true" />} onClick={() => move(1)} />
          </span>
          <h2 aria-live="polite">
            {period === "month"
              ? month.toLocaleString("tr-TR", { month: "long", year: "numeric" })
              : dateRangeLabel(start, days[days.length - 1])}
          </h2>
        </section>

        <section className="calendar-display-controls" aria-label="Görünüm seçenekleri">
          {scopeControl}
          <LiveClockPill timeZone={timeZone} />
          {periodControl}
          <Tooltip content={plannerOpen ? "Planlayıcıyı gizle" : "Planlayıcıyı aç"}>
            <button
              type="button"
              className="planner-toggle"
              aria-label={plannerOpen ? "Planlayıcıyı gizle" : "Planlayıcıyı aç"}
              aria-pressed={plannerOpen}
              onClick={() => setPlannerOpen((open) => !open)}
            >
              {plannerOpen ? <PanelRightClose size={16} aria-hidden="true" /> : <PanelRightOpen size={16} aria-hidden="true" />}
              {!plannerOpen && pendingCount > 0 ? <span className="planner-toggle-count">{pendingCount}</span> : null}
            </button>
          </Tooltip>
        </section>
      </section>

      {editorDialog}

      {error ? <p className="calendar-feedback error" role="alert">{error}</p> : null}
      {notice ? <p className="calendar-feedback success" role="status">{notice}</p> : null}

      <section className="calendar-planning-layout" data-planner-open={plannerOpen}>
        <section className="calendar-main" aria-label="Etkinlikler">
          <RecordsStatus result={calendar.current} loading="Etkinlikler yükleniyor…" onRetry={refresh} />
          {calendar.current && !calendar.current.error && !visibleEvents.length ? (
            <p className={term ? "calendar-feedback calendar-empty-banner" : "calendar-feedback calendar-empty-banner calendar-empty-hint"} role="status">
              {term ? "Bu görünümde aramana uyan etkinlik yok." : "Bu tarih aralığında etkinlik yok."}
            </p>
          ) : null}

          {period === "month" ? (
            <section className="calendar-month">
              <PinnedCalendar
                key={paperStart.revision}
                today={today}
                initialDate={paperStart.date}
                eventCounts={monthCounts}
                onDayChange={selectDay}
              />
              <section className="panel month-agenda" aria-labelledby="agenda-date">
                <header className="agenda-header planner-panel-head">
                  <h2 id="agenda-date">{selectedDate.toLocaleString("tr-TR", dayFormat)}</h2>
                  <button type="button" className="chip-button" onClick={() => add(selectedDate)}>
                    <Plus size={14} aria-hidden="true" />Bu güne etkinlik ekle
                  </button>
                </header>
                <EventRows events={daily} {...rowProps} />
                {calendar.current && !calendar.current.error && !daily.length ? (
                  <p className="muted planning-empty">Bu gün için etkinlik yok.</p>
                ) : null}
              </section>
            </section>
          ) : (
            <>
              {period === "day" ? (
                <section className="mobile-agenda-toolbar">
                  <h3>Ajanda</h3>
                  <button type="button" className="text-button" onClick={() => setMobileTimeline((shown) => !shown)}>
                    {mobileTimeline ? "Liste görünümü" : "Saat çizelgesi"}
                  </button>
                </section>
              ) : null}
              {showMobileAgenda && calendar.current && !calendar.current.error ? (
                <MobileAgenda
                  days={days}
                  today={today}
                  rowProps={rowProps}
                  revealId={revealId}
                  eventsOn={(day) => sortedDay(visibleEvents, day).filter((event) => !day.equals(today) || !event.is_task)}
                  onDay={(date) => { setMobileTimeline(false); navigate(date, "day"); }}
                />
              ) : null}
              {!showMobileAgenda ? <CalendarGrid
                days={days}
                today={today}
                events={visibleEvents}
                timeZone={timeZone}
                revealId={revealId}
                onOpen={edit}
                onCreate={add}
              /> : null}
            </>
          )}
        </section>

        {planner()}
      </section>
    </section>
  );
}
