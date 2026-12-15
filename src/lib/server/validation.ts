import { Temporal } from "@js-temporal/polyfill";
import { z } from "zod";
import { canonicalTimeZone, dateOf, instantOf } from "@/lib/dates";
import type { EventFields } from "@/lib/contracts";

export const id = z.uuid();
export const email = z.email().max(254);
export const profileName = z.string().trim().min(1, "Ad ve soyadını gir.").max(60);
export const newPassword = z.string().min(8, "En az 8 karakterli bir parola gir.")
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Daha kısa bir parola gir.");
export const teamCode = z.string().max(64)
  .transform((value) => value.replace(/[\s-]+/g, "").toUpperCase())
  .refine((value) => /^[0-9A-F]{20}$/.test(value), "Yöneticinin paylaştığı 20 karakterli ekip kodunu gir.");
export const version = z.number().int().min(1).max(2_147_483_647);
export const timeZone = z.string().max(100)
  .regex(/^[a-zA-Z][a-zA-Z0-9_+/-]*$/)
  .refine((text) => {
    try { canonicalTimeZone(text); return true; } catch { return false; }
  }, "Geçerli bir saat dilimi gir.")
  .transform(canonicalTimeZone);

const date = z.iso.date().refine((text) => !text.startsWith("0000"));
const instant = z.iso.datetime({ offset: true }).refine((text) => !text.startsWith("0000"));
const planningMinutes = z.number().int().min(15).max(480).multipleOf(15);
const fields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).nullish(),
  location: z.string().trim().max(300).nullish(),
};

function eventBody<T extends z.ZodRawShape>(extra: T) {
  return z.union([
    z.strictObject({ ...fields, ...extra, all_day: z.literal(true), start_date: date, end_date: date,
      starts_at: z.null().optional(), ends_at: z.null().optional(), planning_minutes: z.null().optional() }),
    z.strictObject({ ...fields, ...extra, all_day: z.literal(false), starts_at: instant, ends_at: instant,
      start_date: z.null().optional(), end_date: z.null().optional(), planning_minutes: z.null().optional() }),
    z.strictObject({ ...fields, ...extra, all_day: z.literal(false), planning_minutes: planningMinutes,
      starts_at: z.null().optional(), ends_at: z.null().optional(), start_date: z.null().optional(), end_date: z.null().optional() }),
  ]);
}

function validPeriod(period: { all_day: boolean; start_date?: string | null; end_date?: string | null; starts_at?: string | null; ends_at?: string | null; planning_minutes?: number | null }) {
  if (period.planning_minutes != null) return true;
  try {
    return period.all_day
      ? Temporal.PlainDate.compare(dateOf(period.start_date!), dateOf(period.end_date!)) < 0
      : Temporal.Instant.compare(instantOf(period.starts_at!), instantOf(period.ends_at!)) < 0;
  } catch {
    return false;
  }
}

const periodMessage = { message: "Bitiş başlangıçtan sonra olmalı." };
export const eventCreate = eventBody({ team_id: id.nullish(), is_task: z.boolean().default(false) }).refine(validPeriod, periodMessage);
export const eventUpdate = eventBody({ version }).refine(validPeriod, periodMessage);
export const availabilityQuery = z.strictObject({ from: date, time_zone: timeZone });

const hackathonFields = {
  title: fields.title,
  application_deadline: date,
  submission_deadline: date,
  note: fields.description,
  application_url: z.string().trim().max(2048)
    .pipe(z.url({ protocol: /^https?$/, normalize: true, error: "HTTP veya HTTPS ile başlayan geçerli bir başvuru bağlantısı gir." }))
    .pipe(z.string().max(2048)).nullish(),
};

const hackathonDeadlineOrder = {
  path: ["submission_deadline"],
  message: "Son teslim tarihi son başvuru tarihinden önce olamaz.",
};

function validHackathonDeadlines({ application_deadline, submission_deadline }: {
  application_deadline: string;
  submission_deadline: string;
}) {
  return application_deadline <= submission_deadline;
}

export const hackathonCreate = z.strictObject(hackathonFields).refine(validHackathonDeadlines, hackathonDeadlineOrder);
export const hackathonUpdate = z.strictObject({ ...hackathonFields, version }).refine(validHackathonDeadlines, hackathonDeadlineOrder);

export const listQuery = z.strictObject({
  from: date,
  to: date,
  view: z.enum(["all", "personal", "team"]).default("all"),
  team_id: id.optional(),
  time_zone: timeZone.optional(),
}).refine(({ from, to, team_id, view }) => {
  const days = dateOf(from).until(dateOf(to)).days;
  return days > 0 && days <= 93 && (!team_id || view === "team");
}, { message: "Tarih aralığını ve ekip filtresini kontrol et." });

export function eventArgs(event: Pick<EventFields, "title"> & {
  description?: string | null;
  location?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  planning_minutes?: number | null;
}) {
  return {
    p_title: event.title,
    p_description: event.description || null,
    p_location: event.location || null,
    p_starts_at: event.starts_at ?? null,
    p_ends_at: event.ends_at ?? null,
    p_start_date: event.start_date ?? null,
    p_end_date: event.end_date ?? null,
    p_planning_minutes: event.planning_minutes ?? null,
  };
}
