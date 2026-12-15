"use client";

import { useEffect, useState } from "react";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { RefreshCw, Sparkles } from "lucide-react";
import type { Availability, CalendarEvent, Slot } from "@/lib/contracts";
import { todayIn } from "@/lib/dates";
import { client, errorText } from "@/lib/client/api";

export function SlotPicker({ event, timeZone, onPick }: {
  event: CalendarEvent;
  timeZone: string;
  onPick: (slot: Slot) => void;
}) {
  const today = todayIn(timeZone).toString();
  const [from, setFrom] = useState(today);
  const [revision, setRevision] = useState(0);
  const [expandedKey, setExpandedKey] = useState("");
  const [result, setResult] = useState<{ key: string; data?: Availability; error?: string }>();
  const key = `${from}/${revision}`;
  const current = result?.key === key ? result : undefined;
  const availability = current?.data;
  const expanded = expandedKey === key;
  const date = new Intl.DateTimeFormat("tr-TR", { timeZone, weekday: "short", day: "numeric", month: "short" });
  const time = new Intl.DateTimeFormat("tr-TR", { timeZone, hour: "2-digit", minute: "2-digit" });

  useEffect(() => {
    if (!from || from < today) return;
    const controller = new AbortController();
    client.availability(event.id, from, timeZone, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ key, data }); })
      .catch((failure) => { if (!controller.signal.aborted) setResult({ key, error: errorText(failure) }); });
    return () => controller.abort();
  }, [event.id, from, key, timeZone, today]);

  return (
    <section className="slot-picker stack" aria-label="Müsait saatler">
      <header className="slot-picker-head">
        <div>
          <h4>
            <Sparkles size={14} aria-hidden="true" />
            {event.team_id ? "Ortak saat önerileri" : "Müsait saatler"}
          </h4>
          <p className="muted slot-picker-sub">7 gün, 09.00–18.00 · {event.planning_minutes} dakika</p>
        </div>
        <label className="slot-picker-date">
          Arama başlangıcı
          <input type="date" value={from} min={today} onChange={(change) => setFrom(change.target.value)} />
        </label>
      </header>

      <div className="row between">
        {event.team_id && availability && availability.checked < availability.total ? (
          <p className="muted slot-picker-note">
            {availability.total} üyeden {availability.checked} kişinin takvimi kontrol edildi. Diğer üyeler Ekibim ekranından müsaitlik paylaşımını açabilir.
          </p>
        ) : <span />}
        <button type="button" className="text-button slot-refresh" disabled={!current} onClick={() => setRevision((value) => value + 1)}>
          <RefreshCw size={13} aria-hidden="true" />Saatleri yenile
        </button>
      </div>

      {!from || from < today ? <p className="muted">Bugün veya daha ileri bir tarih seç.</p> : null}
      {from >= today && !current ? <p role="status" className="muted">Saatler kontrol ediliyor…</p> : null}
      {current?.error ? (
        <p role="alert" className="error">
          {current.error}{" "}
          <button type="button" onClick={() => setRevision((value) => value + 1)}>Tekrar dene</button>
        </p>
      ) : null}

      {availability ? (
        <>
          {!availability.slots.length ? <p className="muted">Bu aralıkta önerilecek saat kalmadı. Başka bir başlangıç günü seç.</p> : null}
          <ul className="slot-list">
            {(expanded ? availability.slots : availability.slots.slice(0, 6)).map((slot) => {
              const start = new Date(slot.starts_at);
              const label = `${date.format(start)} · ${time.format(start)}–${time.format(new Date(slot.ends_at))}`;
              const allFree = event.team_id ? slot.available === availability.total : Boolean(slot.available);
              return (
                <li key={slot.starts_at} className="slot-row">
                  <Text type="inherit" className="slot-row-info">
                    <time dateTime={slot.starts_at}>{label}</time>
                    <small className="slot-row-status">
                      <StatusDot variant={allFree ? "success" : "warning"} label="Uygunluk" />
                      {event.team_id ? `${slot.available}/${availability.total} müsait` : slot.available ? "Müsait" : "Çakışıyor"}
                    </small>
                  </Text>
                  <button type="button" className="chip-button" onClick={() => onPick(slot)} aria-label={`${label}, saati seç`}>
                    Seç
                  </button>
                </li>
              );
            })}
          </ul>
          {availability.slots.length > 6 ? (
            <button
              type="button"
              className="text-button"
              aria-expanded={expanded}
              onClick={() => setExpandedKey(expanded ? "" : key)}
            >
              {expanded ? "Daha az saat göster" : "Diğer saatleri göster"}
            </button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
