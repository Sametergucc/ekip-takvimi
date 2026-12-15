"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Temporal } from "@js-temporal/polyfill";
import { CalendarClock, CheckCircle2, ChevronDown, Clock, MapPin, RotateCcw, Trash2 } from "lucide-react";
import type { CalendarEvent, EventFields, Slot, Team } from "@/lib/contracts";
import { dateOf, instantOf, localToInstant, todayIn } from "@/lib/dates";
import { client, errorText, RequestFailure } from "@/lib/client/api";
import { SlotPicker } from "./slot-picker";

type Props = {
  event?: CalendarEvent;
  teams: Team[];
  personal: boolean;
  teamId?: string;
  timeZone: string;
  initialDate?: string;
  initialHour?: number;
  initialTask?: boolean;
  initialQueue?: boolean;
  onClose: () => void;
  onSaved: (event?: CalendarEvent) => void;
  onReload: (event: CalendarEvent) => void;
};

export function EventEditor({
  event,
  teams,
  personal,
  teamId,
  timeZone,
  initialDate,
  initialHour = 9,
  initialTask,
  initialQueue,
  onClose,
  onSaved,
  onReload,
}: Props) {
  const selectedDay = initialDate ?? todayIn(timeZone).toString();
  const [allDay, setAllDay] = useState(event?.all_day ?? false);
  const [queued, setQueued] = useState(event ? event.planning_minutes != null : Boolean(initialQueue));
  const [minutes, setMinutes] = useState(String(event?.planning_minutes ?? 60));
  const [slot, setSlot] = useState<Slot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const endEdited = useRef(false);

  useEffect(() => { titleInput.current?.focus(); }, []);

  function wallTime(instant: string) {
    return instantOf(instant).toZonedDateTimeISO(timeZone).toPlainDateTime().toString({ smallestUnit: "second" });
  }

  const oldStart = event?.starts_at ? wallTime(event.starts_at) : null;
  const oldEnd = event?.ends_at ? wallTime(event.ends_at) : null;
  const draftStart = dateOf(selectedDay).toPlainDateTime({ hour: initialHour });
  const startTime = slot ? wallTime(slot.starts_at) : oldStart ?? draftStart.toString({ smallestUnit: "second" });
  const endTime = slot ? wallTime(slot.ends_at) : oldEnd ?? draftStart
    .add({ minutes: event?.planning_minutes ?? 60 }).toString({ smallestUnit: "second" });
  const firstDay = event?.start_date ?? startTime.slice(0, 10);
  const lastDay = event?.end_date ? dateOf(event.end_date).subtract({ days: 1 }).toString() : endTime.slice(0, 10);

  function syncEnd(change: ChangeEvent<HTMLInputElement>) {
    const start = change.currentTarget;
    const end = start.form?.elements.namedItem("end");
    if (endEdited.current || !(end instanceof HTMLInputElement) || !start.value) return;

    if (allDay) {
      const extraDays = dateOf(firstDay).until(dateOf(lastDay)).days;
      end.value = dateOf(start.value).add({ days: extraDays }).toString();
    } else {
      const from = slot?.starts_at ?? event?.starts_at;
      const to = slot?.ends_at ?? event?.ends_at;
      const duration = from && to ? instantOf(from).until(instantOf(to), { largestUnit: "hours" })
        : { minutes: event?.planning_minutes ?? 60 };
      end.value = Temporal.PlainDateTime.from(start.value).add(duration).toString({ smallestUnit: "second" });
    }
  }

  async function save(submit: FormEvent<HTMLFormElement>) {
    submit.preventDefault();
    const form = new FormData(submit.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "");
    const scope = value("scope") || null;
    const fields = { title: value("title"), description: value("description") || null, location: value("location") || null };
    if (!fields.title.trim()) {
      setError("Bir başlık yaz.");
      titleInput.current?.focus();
      return;
    }
    let payload: EventFields;

    try {
      const start = value("start");
      const end = value("end");
      const asInstant = (text: string, oldLocal: string | null, oldInstant?: string | null) =>
        oldLocal && oldInstant && Temporal.PlainDateTime.from(text).equals(Temporal.PlainDateTime.from(oldLocal))
          ? oldInstant
          : localToInstant(text, timeZone).toString();

      if (queued) {
        payload = { ...fields, all_day: false, planning_minutes: Number(value("minutes")), start_date: null, end_date: null, starts_at: null, ends_at: null };
      } else if (allDay) {
        payload = { ...fields, all_day: true, start_date: dateOf(start).toString(), end_date: dateOf(end).add({ days: 1 }).toString(), starts_at: null, ends_at: null };
      } else {
        payload = {
          ...fields,
          all_day: false,
          starts_at: asInstant(start, slot ? startTime : oldStart, slot?.starts_at ?? event?.starts_at),
          ends_at: asInstant(end, slot ? endTime : oldEnd, slot?.ends_at ?? event?.ends_at),
          start_date: null,
          end_date: null,
        };
      }
    } catch {
      setError("Seçilen başlangıç veya bitiş saati bu saat diliminde geçerli ya da tek anlamlı değil.");
      return;
    }

    await mutate(async () => {
      const saved = event ? await client.updateEvent(event.id, { ...payload, version: event.version })
        : await client.createEvent({ ...payload, team_id: scope, is_task: value("kind") === "task" });
      onSaved(saved);
    });
  }

  async function mutate(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (failure) {
      setError(errorText(failure));
      setConflict(failure instanceof RequestFailure && failure.code === "event_version_conflict");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!event || !window.confirm(event.is_task ? "Bu yapılacak silinsin mi?" : "Bu etkinlik silinsin mi?")) return;
    await mutate(async () => {
      await client.deleteEvent(event.id, event.version);
      onSaved();
    });
  }

  async function reload() {
    if (event) await mutate(async () => onReload(await client.event(event.id)));
  }

  const title = event ? event.is_task ? "Yapılacağı düzenle" : "Etkinliği düzenle"
    : initialQueue ? "Planlama sırasına ekle" : initialTask ? "Yapılacak ekle" : "Etkinlik ekle";
  const scope = event?.team_id ? teams.find((team) => team.id === event.team_id)?.name ?? "Ekip" : "Kişisel";

  return (
    <Dialog
      isOpen
      onOpenChange={(open) => { if (!open && !busy) onClose(); }}
      purpose={busy ? "required" : "form"}
      width="min(36rem, calc(100vw - 2rem))"
      maxHeight="90dvh"
      padding={3}
    >
      <DialogHeader title={title} subtitle={event ? `${scope} takvimi` : undefined} />
      <form className="calendar-editor" onSubmit={save}>
        {(!event && !personal) || !event ? (
          <div className="editor-meta-grid">
            {event || personal ? null : (
              <label>
                Takvim
                <span className="select-shell select-shell-full">
                  <select name="scope" defaultValue={teamId ?? ""}>
                    <option value="">Kişisel</option>
                    {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                  </select>
                  <ChevronDown className="select-chevron" size={14} aria-hidden="true" />
                </span>
              </label>
            )}
            {event ? null : (
              <label>
                Tür
                <span className="select-shell select-shell-full">
                  <select name="kind" defaultValue={initialTask ? "task" : "event"}>
                    <option value="event">Etkinlik</option>
                    <option value="task">Yapılacak</option>
                  </select>
                  <ChevronDown className="select-chevron" size={14} aria-hidden="true" />
                </span>
              </label>
            )}
          </div>
        ) : null}

        <label>
          Başlık
          <input ref={titleInput} name="title" placeholder="Örn. Haftalık tasarım değerlendirmesi" defaultValue={event?.title} maxLength={200} required />
        </label>

        <section className="editor-schedule-card">
          <div className="editor-toggle-row">
            <label className="pill-checkbox">
              <input
                type="checkbox"
                checked={queued}
                onChange={(change) => {
                  endEdited.current = false;
                  setQueued(change.target.checked);
                }}
              />
              <CalendarClock size={14} aria-hidden="true" />
              <span>Tarihi sonra belirlenecek</span>
            </label>

            {!queued ? (
              <label className="pill-checkbox">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(change) => {
                    endEdited.current = false;
                    setAllDay(change.target.checked);
                  }}
                />
                <span>Tüm gün</span>
              </label>
            ) : null}
          </div>

          {queued ? (
            <div className="stack">
              <label>
                Tahmini süre (dakika)
                <input
                  type="number"
                  name="minutes"
                  min={15}
                  max={480}
                  step={15}
                  value={minutes}
                  onChange={(change) => setMinutes(change.target.value)}
                  required
                />
              </label>
              {event?.planning_minutes && !conflict && Number(minutes) === event.planning_minutes ? (
                <SlotPicker
                  event={event}
                  timeZone={timeZone}
                  onPick={(selection) => {
                    endEdited.current = false;
                    setSlot(selection);
                    setAllDay(false);
                    setQueued(false);
                  }}
                />
              ) : null}
              {event?.planning_minutes && Number(minutes) !== event.planning_minutes ? (
                <p className="muted editor-hint">Yeni süreye göre saat aramak için önce kaydet.</p>
              ) : null}
            </div>
          ) : allDay ? (
            <div className="editor-time-grid" key="day">
              <label>
                Başlangıç tarihi
                <input type="date" name="start" defaultValue={firstDay} onChange={syncEnd} required />
              </label>
              <label>
                Son gün
                <input type="date" name="end" defaultValue={lastDay} onChange={() => { endEdited.current = true; }} required />
              </label>
            </div>
          ) : (
            <div className="editor-time-grid" key={slot?.starts_at ?? "time"}>
              <label>
                Başlangıç
                <input type="datetime-local" name="start" step="1" defaultValue={startTime} onChange={syncEnd} required />
              </label>
              <label>
                Bitiş
                <input type="datetime-local" name="end" step="1" defaultValue={endTime} onChange={() => { endEdited.current = true; }} required />
              </label>
            </div>
          )}
        </section>

        <label>
          <span className="label-with-icon"><MapPin size={13} aria-hidden="true" />Konum</span>
          <input name="location" placeholder="Toplantı odası veya bağlantı" defaultValue={event?.location ?? ""} maxLength={300} />
        </label>

        <label>
          Açıklama
          <textarea name="description" placeholder="Gündem notları veya ayrıntılar…" defaultValue={event?.description ?? ""} maxLength={5000} />
        </label>

        {error ? <p role="alert" className="error editor-error">{error}</p> : null}

        <footer className="editor-actions">
          <div className="editor-actions-left">
            {event ? (
              <button type="button" className="danger-button" onClick={remove} disabled={busy || conflict}>
                <Trash2 size={14} aria-hidden="true" />Sil
              </button>
            ) : null}
            {event?.is_task && event.planning_minutes == null ? (
              <button
                type="button"
                disabled={busy || conflict}
                onClick={() => void mutate(async () => onSaved(await client.completeTask(event.id, event.version, !event.completed_at)))}
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                {event.completed_at ? "Yeniden aç" : "Tamamla"}
              </button>
            ) : null}
            {conflict ? (
              <button type="button" onClick={reload} disabled={busy}>
                <RotateCcw size={14} aria-hidden="true" />Güncel kaydı yükle
              </button>
            ) : null}
          </div>

          <div className="editor-actions-right">
            <button type="button" className="ghost-button" onClick={onClose} disabled={busy}>Kapat</button>
            <button className="primary" disabled={busy || conflict}>
              <Clock size={14} aria-hidden="true" />Kaydet
            </button>
          </div>
        </footer>
      </form>
    </Dialog>
  );
}
