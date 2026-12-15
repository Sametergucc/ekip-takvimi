"use client";

import { useEffect, useRef, useState } from "react";
import type { Temporal } from "@js-temporal/polyfill";
import { client, errorText } from "@/lib/client/api";
import { TearOffCalendar, type CalendarNote, type CalendarNotes } from "./ui/tear-off-calendar";

type Props = {
  today: Temporal.PlainDate;
  initialDate?: Temporal.PlainDate;
  eventCounts: Readonly<Record<string, number>>;
  onDayChange: (day: string) => void;
};

function setNote(notes: CalendarNotes, day: string, note: CalendarNote | undefined) {
  if (note) return { ...notes, [day]: note };
  const next = { ...notes };
  delete next[day];
  return next;
}

export function PinnedCalendar({ today, initialDate = today, eventCounts, onDayChange }: Props) {
  const [notes, setNotes] = useState<CalendarNotes | null>(null);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const optimistic = useRef<CalendarNotes>({});
  const saved = useRef<CalendarNotes>({});
  const queue = useRef(Promise.resolve());
  const active = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    active.current = true;
    client.notes(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      optimistic.current = result;
      saved.current = result;
      setNotes(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(errorText(failure));
    });
    return () => {
      active.current = false;
      controller.abort();
    };
  }, [loadAttempt]);

  function changeNotes(next: CalendarNotes) {
    const previous = optimistic.current;
    const day = [...new Set([...Object.keys(previous), ...Object.keys(next)])]
      .find((key) => previous[key] !== next[key]);

    if (!day) return;
    const note = next[day];
    optimistic.current = next;
    setNotes(next);
    setError("");

    queue.current = queue.current.then(async () => {
      if (!active.current) return;
      try {
        if (note) await client.saveNote(day, note);
        else await client.deleteNote(day);
        saved.current = setNote(saved.current, day, note);
      } catch (failure) {
        if (!active.current) return;
        if (optimistic.current[day] === note) {
          optimistic.current = setNote(optimistic.current, day, saved.current[day]);
          setNotes(optimistic.current);
        }
        setError("Not kaydedilemedi. " + errorText(failure));
      }
    });
  }

  const browserDate = new Date(today.year, today.month - 1, today.day, 12);
  const initialDay = new Date(initialDate.year, initialDate.month - 1, initialDate.day, 12);

  return <section className="paper-calendar" aria-label="Ay yapraklı takvim">
    {error && <p className="workspace-message error" role="alert">{error}
      {!notes && <button type="button" onClick={() => { setError(""); setLoadAttempt((attempt) => attempt + 1); }}>Tekrar dene</button>}
    </p>}
    {notes ? <TearOffCalendar
      today={browserDate} defaultMonth={initialDay} defaultDay={initialDay} locale="tr-TR" weekStartsOn={1} accent="var(--accent)"
      loadNoteFont={false} notes={notes} onNotesChange={changeNotes}
      onDayChange={onDayChange} eventCounts={eventCounts}
    /> : !error && <p className="panel" role="status">Takvim hazırlanıyor…</p>}
  </section>;
}
