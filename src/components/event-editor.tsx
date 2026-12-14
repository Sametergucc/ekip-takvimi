"use client";

import { useState, type FormEvent } from "react";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Temporal } from "@js-temporal/polyfill";
import type { CalendarEvent, EventFields, Team } from "@/lib/contracts";
import { dateOf, instantOf, localToInstant, todayIn } from "@/lib/dates";
import { client, errorText, RequestFailure } from "@/lib/client/api";

type Props = {
  event?: CalendarEvent;
  teams: Team[];
  personal: boolean;
  teamId?: string;
  timeZone: string;
  initialDate?: string;
  initialHour?: number;
  onClose: () => void;
  onSaved: () => void;
  onReload: (event: CalendarEvent) => void;
};

export function EventEditor({ event, teams, personal, teamId, timeZone, initialDate, initialHour = 9, onClose, onSaved, onReload }: Props) {
  const selectedDay = initialDate ?? todayIn(timeZone).toString();
  const [allDay, setAllDay] = useState(event?.all_day ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);

  function wallTime(instant: string) {
    return instantOf(instant).toZonedDateTimeISO(timeZone).toPlainDateTime().toString({ smallestUnit: "second" });
  }

  const draftStart = dateOf(selectedDay).toPlainDateTime({ hour: initialHour });
  const startTime = event?.starts_at ? wallTime(event.starts_at) : draftStart.toString({ smallestUnit: "second" });
  const endTime = event?.ends_at ? wallTime(event.ends_at) : draftStart.add({ hours: 1 }).toString({ smallestUnit: "second" });

  async function save(submit: FormEvent<HTMLFormElement>) {
    submit.preventDefault();
    const form = new FormData(submit.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "");
    const scope = value("scope") || null;
    const fields = { title: value("title"), description: value("description") || null, location: value("location") || null };
    let payload: EventFields;

    try {
      const start = value("start");
      const end = value("end");
      const asInstant = (text: string, oldLocal: string, oldInstant?: string | null) =>
        oldInstant && Temporal.PlainDateTime.from(text).equals(Temporal.PlainDateTime.from(oldLocal))
          ? oldInstant
          : localToInstant(text, timeZone).toString();

      payload = allDay
        ? { ...fields, all_day: true, start_date: dateOf(start).toString(), end_date: dateOf(end).add({ days: 1 }).toString(), starts_at: null, ends_at: null }
        : { ...fields, all_day: false, starts_at: asInstant(start, startTime, event?.starts_at), ends_at: asInstant(end, endTime, event?.ends_at), start_date: null, end_date: null };
    } catch {
      setError("Seçilen başlangıç veya bitiş saati bu saat diliminde geçerli ya da tek anlamlı değil.");
      return;
    }

    await mutate(async () => {
      if (event) await client.updateEvent(event.id, { ...payload, version: event.version });
      else await client.createEvent({ ...payload, team_id: scope });
      onSaved();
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
    if (!event || !window.confirm("Bu etkinlik silinsin mi?")) return;
    await mutate(async () => {
      await client.deleteEvent(event.id, event.version);
      onSaved();
    });
  }

  async function reload() {
    if (event) await mutate(async () => onReload(await client.event(event.id)));
  }

  const scope = event?.team_id ? teams.find((team) => team.id === event.team_id)?.name ?? "Ekip" : "Kişisel";
  return <Dialog isOpen onOpenChange={(open) => { if (!open && !busy) onClose(); }}
    purpose={busy ? "required" : "form"} width="min(34rem, calc(100vw - 2rem))" maxHeight="90dvh" padding={3}>
    <DialogHeader title={event ? "Etkinliği düzenle" : "Etkinlik ekle"} subtitle={event ? scope : undefined} />
    <form className="calendar-editor" onSubmit={save}>
      {event || personal ? null : <label>Takvim
        <select name="scope" defaultValue={teamId ?? ""}>
          <option value="">Kişisel</option>
          {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </label>}
      <label>Başlık<input name="title" defaultValue={event?.title} maxLength={200} required /></label>
      <label>Açıklama<textarea name="description" defaultValue={event?.description ?? ""} maxLength={5000} /></label>
      <label>Konum<input name="location" defaultValue={event?.location ?? ""} maxLength={300} /></label>
      <label><input type="checkbox" checked={allDay} onChange={(change) => setAllDay(change.target.checked)} /> Tüm gün</label>
      {allDay ? <section className="row" key="day">
        <label>Başlangıç tarihi<input type="date" name="start" defaultValue={event?.start_date ?? startTime.slice(0, 10)} required /></label>
        <label>Son gün<input type="date" name="end" defaultValue={event?.end_date ? dateOf(event.end_date).subtract({ days: 1 }).toString() : endTime.slice(0, 10)} required /></label>
      </section> : <section className="row" key="time">
        <label>Başlangıç<input type="datetime-local" name="start" step="1" defaultValue={startTime} required /></label>
        <label>Bitiş<input type="datetime-local" name="end" step="1" defaultValue={endTime} required /></label>
      </section>}
      {error ? <p role="alert" className="error">{error}</p> : null}
      <footer className="row">
        <button className="primary" disabled={busy || conflict}>Kaydet</button>
        {event ? <button type="button" onClick={remove} disabled={busy || conflict}>Sil</button> : null}
        {conflict ? <button type="button" onClick={reload} disabled={busy}>Güncel kaydı yükle</button> : null}
        <button type="button" onClick={onClose} disabled={busy}>Kapat</button>
      </footer>
    </form>
  </Dialog>;
}
