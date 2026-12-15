"use client";

import { useEffect, useState } from "react";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Temporal } from "@js-temporal/polyfill";

export function LiveClockPill({ timeZone }: { timeZone: string }) {
  const [clock, setClock] = useState(() => formatNow(timeZone));

  useEffect(() => {
    setClock(formatNow(timeZone));
    const timer = window.setInterval(() => setClock(formatNow(timeZone)), 30_000);
    return () => window.clearInterval(timer);
  }, [timeZone]);

  const zoneName =
    timeZone === "Europe/Istanbul"
      ? "İstanbul"
      : timeZone.split("/").at(-1)?.replaceAll("_", " ") ?? timeZone;
  const offset = Temporal.Now.zonedDateTimeISO(timeZone).offset;

  return (
    <p className="calendar-zone" title={`${timeZone} (UTC${offset})`}>
      <StatusDot variant="success" label="Canlı saat" isPulsing />
      <span className="calendar-zone-city">{zoneName}</span>
      <span className="calendar-zone-sep" aria-hidden="true">·</span>
      <time className="calendar-zone-time">{clock}</time>
      <small>UTC{offset}</small>
    </p>
  );
}

function formatNow(timeZone: string) {
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
}
