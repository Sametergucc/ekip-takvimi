"use client";

import { useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Temporal } from "@js-temporal/polyfill";
import { CalendarCheck, ChevronLeft, ChevronRight, ListTodo, Menu, Plus, Search, X } from "lucide-react";
import type { CalendarEvent } from "@/lib/contracts";
import { calendarColor } from "./calendar-grid";
import { EventRows } from "./calendar-planner";

export function monthWindow(date: Temporal.PlainDate) {
  const month = date.with({ day: 1 });
  const lead = month.dayOfWeek - 1;
  const start = month.subtract({ days: lead });
  const weeks = Math.ceil((lead + month.daysInMonth) / 7);
  return { month, start, weeks, end: start.add({ weeks }) };
}

const weekdays = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const fullDate = { weekday: "long", day: "numeric", month: "long", year: "numeric" } as const;

type Props = {
  selected: Temporal.PlainDate;
  today: Temporal.PlainDate;
  calendarName: string;
  search: string;
  loading: boolean;
  error?: string;
  notice: string;
  eventsOn: (date: Temporal.PlainDate) => CalendarEvent[];
  rowActions: Omit<ComponentProps<typeof EventRows>, "events">;
  controls: ReactNode;
  navigation: (close: () => void) => ReactNode;
  planning: (close: () => void) => ReactNode;
  onSearch: (text: string) => void;
  onSelect: (date: Temporal.PlainDate) => void;
  onAdd: (date: Temporal.PlainDate) => void;
  onRetry: () => void;
};

export function PhoneMonth({ selected, today, calendarName, search, loading, error, notice, eventsOn, rowActions,
  controls, navigation, planning, onSearch, onSelect, onAdd, onRetry }: Props) {
  const [sheet, setSheet] = useState<"day" | "menu" | "plans" | null>(null);
  const [showSearch, setShowSearch] = useState(Boolean(search));
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const { year, month: monthNumber } = selected;
  const { month, weeks, days } = useMemo(() => {
    const bounds = monthWindow(Temporal.PlainDate.from({ year, month: monthNumber, day: 1 }));
    return { ...bounds, days: Array.from({ length: bounds.weeks * 7 }, (_, index) => {
      const date = bounds.start.add({ days: index });
      return { date, records: eventsOn(date) };
    }) };
  }, [year, monthNumber, eventsOn]);
  const daily = sheet === "day" ? days.find(({ date }) => date.equals(selected))?.records ?? [] : [];
  const monthName = month.toLocaleString("tr-TR", { month: "long" });
  const closeSheet = () => setSheet(null);

  function closeSearch() {
    setShowSearch(false);
    onSearch("");
    searchButton.current?.focus();
  }

  function toggleSearch() {
    if (showSearch) {
      closeSearch();
      return;
    }
    flushSync(() => setShowSearch(true));
    searchInput.current?.focus();
  }

  function add() {
    closeSheet();
    onAdd(selected);
  }

  return <section className="phone-month-view" aria-labelledby="phone-month-title">
    <header className="phone-month-header">
      <button type="button" className="phone-calendar-icon" aria-label="Takvim menüsü" aria-haspopup="dialog" onClick={() => setSheet("menu")}>
        <Menu size={22} aria-hidden="true" />
      </button>
      <section className="phone-month-heading">
        <h1 id="phone-month-title" aria-live="polite">{monthName} <small>{month.year}</small></h1>
        <p>{calendarName}</p>
      </section>
      <button ref={searchButton} type="button" className="phone-calendar-icon" aria-label={showSearch ? "Aramayı kapat" : "Etkinlik ara"}
        aria-expanded={showSearch} onClick={toggleSearch}>
        {showSearch ? <X size={21} aria-hidden="true" /> : <Search size={21} aria-hidden="true" />}
      </button>
      <button type="button" className="phone-calendar-icon phone-calendar-today" aria-label="Bugün" onClick={() => onSelect(today)}>
        <CalendarCheck size={21} aria-hidden="true" />
      </button>
    </header>

    {showSearch && <label className="phone-calendar-search">
      <input ref={searchInput} type="search" aria-label="Görünümde etkinlik ara" placeholder="Bu ayda etkinlik ara…" value={search}
        onChange={(event) => onSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") closeSearch(); }} />
    </label>}

    <section className="phone-month-pad" aria-label="Aylık takvim">
      <header className="phone-month-controls">
        <button type="button" className="phone-calendar-icon" aria-label="Önceki ay" onClick={() => onSelect(selected.subtract({ months: 1 }))}>
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <p role="status">{loading ? "Yükleniyor…" : search.trim() && !days.some(({ records }) => records.length) ? "Eşleşen etkinlik yok" : "Ay görünümü"}</p>
        <button type="button" className="phone-calendar-icon" aria-label="Sonraki ay" onClick={() => onSelect(selected.add({ months: 1 }))}>
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </header>
      {error && <p className="phone-calendar-error" role="alert">{error} <button type="button" onClick={onRetry}>Tekrar dene</button></p>}
      <ul className="phone-month-weekdays" aria-hidden="true">{weekdays.map((day) => <li key={day}>{day}</li>)}</ul>
      <ol className="phone-month-grid" style={{ "--phone-weeks": weeks } as CSSProperties}
        onTouchStart={(event) => {
          swipeStart.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
        }} onTouchCancel={() => { swipeStart.current = null; }} onTouchEnd={(event) => {
          const before = swipeStart.current;
          swipeStart.current = null;
          if (!before || event.changedTouches.length !== 1) return;
          const dx = event.changedTouches[0].clientX - before.x;
          const dy = event.changedTouches[0].clientY - before.y;
          if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.5) onSelect(selected.add({ months: dx < 0 ? 1 : -1 }));
        }}>
        {days.map(({ date, records }) => <li key={date.toString()}>
          <button type="button" className="phone-day" aria-current={date.equals(today) ? "date" : undefined}
            aria-pressed={date.equals(selected)} aria-haspopup="dialog" data-outside={date.month !== month.month}
            data-weekend={date.dayOfWeek > 5} data-events={records.length > 0}
            aria-label={`${date.toLocaleString("tr-TR", fullDate)}${records.length ? `, ${records.length} etkinlik` : ""}`}
            onClick={() => { onSelect(date); setSheet("day"); }}>
            <time dateTime={date.toString()}>{date.day}</time>
            {records.slice(0, 2).map((record) => <small key={record.id} className="phone-day-event" aria-hidden="true"
              data-calendar-color={calendarColor(record.team_id)} data-all-day={record.all_day}>{record.title}</small>)}
            {records.length > 2 && <small aria-hidden="true" className="phone-day-more">+{records.length - 2}</small>}
          </button>
        </li>)}
      </ol>
    </section>

    <footer className="phone-month-footer">
      {notice && <p role="status">{notice}</p>}
      <button type="button" className="phone-calendar-add" onClick={add}><Plus size={20} aria-hidden="true" />Etkinlik ekle</button>
    </footer>

    {sheet && <Dialog isOpen width="min(100%, 38rem)" maxHeight="min(84dvh, 42rem)" padding={0}
      onOpenChange={(open) => { if (!open) closeSheet(); }}>
      <section className="phone-sheet" data-sheet={sheet}>
        <DialogHeader title={sheet === "day" ? selected.toLocaleString("tr-TR", fullDate) : sheet === "menu" ? "Ekip Takvimi" : "Planlayıcı"}
          onOpenChange={(open) => { if (!open) closeSheet(); }} />
        {sheet === "day" ? <>
          <section className="phone-sheet-body" aria-label="Günün ajandası">
            <EventRows events={daily} {...rowActions} onEdit={(event) => { closeSheet(); rowActions.onEdit(event); }} />
            {!daily.length && <p className="phone-sheet-empty">{loading ? "Etkinlikler yükleniyor…" : error || "Bu gün için etkinlik yok."}</p>}
          </section>
          <footer className="phone-sheet-footer">
            <button type="button" className="phone-calendar-add" onClick={add}><Plus size={20} aria-hidden="true" />Bu güne etkinlik ekle</button>
          </footer>
        </> : sheet === "menu" ? <section className="phone-sheet-body phone-sheet-menu">
          {navigation(closeSheet)}
          <section className="phone-sheet-controls" aria-label="Takvim filtreleri" onChange={closeSheet}>{controls}</section>
          <button type="button" onClick={() => setSheet("plans")}><ListTodo size={17} aria-hidden="true" />Planlayıcı</button>
        </section> : <section className="phone-sheet-body phone-sheet-plans">{planning(closeSheet)}</section>}
      </section>
    </Dialog>}
  </section>;
}
