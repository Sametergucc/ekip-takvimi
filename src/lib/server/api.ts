import type { AuthError, PostgrestError, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { appOrigin, supabaseServer, type DatabaseClient } from "./supabase";

const messages: Record<string, string> = {
  authentication_required: "Devam etmek için giriş yap.",
  forbidden: "Bu işlem için yetkin yok.",
  not_found: "Kayıt bulunamadı.",
  invalid_input: "Gönderilen bilgileri kontrol et.",
  invalid_time_zone: "Geçerli bir saat dilimi gir.",
  invalid_range: "En fazla 93 günlük geçerli bir tarih aralığı gir.",
  invalid_email: "Geçerli bir e-posta adresi gir.",
  invalid_team_code: "Ekip kodu 20 karakter olmalı. Yöneticinin paylaştığı kodu kontrol et.",
  team_code_not_found: "Ekip kodu geçersiz veya yenilenmiş. Yöneticiden güncel kodu iste.",
  admin_cannot_be_removed: "Ekibin yöneticisi çıkarılamaz.",
  event_version_conflict: "Etkinlik değişti. Güncel kaydı yeniden yükle.",
  hackathon_version_conflict: "Hackathon değişti. Güncel kaydı yeniden yükle.",
  note_version_conflict: "Not başka bir oturumda değişti. Güncel kaydı listeden aç.",
  invalid_credentials: "E-posta adresini ve parolanı kontrol et.",
  user_already_exists: "Bu adresle bir hesap var. Mevcut hesabınla giriş yap.",
  signup_unavailable: "Kayıt şu anda tamamlanamadı.",
  weak_password: "Daha güçlü bir parola seç.",
  rate_limited: "Çok fazla istek gönderildi. Biraz bekleyip tekrar dene.",
  server_error: "İşlem şu anda tamamlanamadı.",
};

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly fields?: z.ZodIssue[]) {
    super(messages[code] ?? messages.server_error);
  }
}

export function json<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function noContent() {
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
}

export function validated<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "invalid_input", parsed.error.issues);
  return parsed.data;
}

export async function body<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const input = await request.json().catch(() => {
    throw new ApiError(400, "invalid_input");
  });
  return validated(schema, input);
}

export function dbData<T>(result: { data: T; error: PostgrestError | null }): T {
  if (!result.error) return result.data;
  const { code, message } = result.error;
  if (/^PT4[0-9]{2}$/.test(code) && Object.hasOwn(messages, message)) {
    throw new ApiError(Number(code.slice(2)), message);
  }
  if (code === "42501") throw new ApiError(403, "forbidden");
  if (["23502", "23514", "22007", "22008", "22P02"].includes(code)) {
    throw new ApiError(400, "invalid_input");
  }
  throw new Error("Calendar database operation failed (" + code + ")");
}

export function checkAuthError(error: AuthError | null) {
  if (!error) return;
  if (error.status === 429) throw new ApiError(429, "rate_limited");
  if (error.code && Object.hasOwn(messages, error.code)) {
    throw new ApiError(error.code === "invalid_credentials" ? 401 : 400, error.code);
  }
  if ([400, 401, 403, 422].includes(error.status ?? 0)) throw new ApiError(400, "invalid_input");
  throw new Error("Authentication service request failed");
}

type Handler = (db: DatabaseClient) => Promise<Response>;
type UserHandler = (db: DatabaseClient, user: User) => Promise<Response>;

export async function api(request: Request, handler: Handler) {
  try {
    const origin = request.headers.get("origin");
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && origin && origin !== appOrigin()) {
      throw new ApiError(403, "forbidden");
    }
    return await handler(await supabaseServer());
  } catch (error) {
    if (!(error instanceof ApiError)) {
      console.error(error instanceof Error ? error.message : "Unexpected calendar API error");
      error = new ApiError(500, "server_error");
    }
    const failure = error as ApiError;
    return NextResponse.json(
      { error: { code: failure.code, message: failure.message, fields: failure.fields?.map(({ path, message }) => ({ path, message })) } },
      { status: failure.status, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

export function withUser(request: Request, handler: UserHandler) {
  return api(request, async (db) => {
    const { data: { user }, error } = await db.auth.getUser();
    if (error && error.name !== "AuthSessionMissingError" && ![400, 401, 403].includes(error.status ?? 0)) {
      checkAuthError(error);
    }
    if (!user) throw new ApiError(401, "authentication_required");
    return handler(db, user);
  });
}
