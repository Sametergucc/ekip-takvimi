import { Temporal } from "@js-temporal/polyfill";

export const defaultTimeZone = "Europe/Istanbul";

export function dateOf(text: string) {
  return Temporal.PlainDate.from(text);
}

export function instantOf(text: string) {
  return Temporal.Instant.from(text);
}

export function canonicalTimeZone(text: string) {
  return new Intl.DateTimeFormat("en", { timeZone: text }).resolvedOptions().timeZone;
}

export function localToInstant(text: string, timeZone: string) {
  // Ambiguous or nonexistent wall times require the user to pick another time.
  return Temporal.PlainDateTime.from(text).toZonedDateTime(timeZone, { disambiguation: "reject" }).toInstant();
}

export function startOfDate(text: string, timeZone: string) {
  return dateOf(text).toZonedDateTime(timeZone).toInstant().toString();
}

export function todayIn(timeZone: string) {
  return Temporal.Now.plainDateISO(timeZone);
}
