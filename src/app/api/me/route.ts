import { z } from "zod";
import { body, checkAuthError, dbData, json, noContent, withUser } from "@/lib/server/api";
import { newPassword, profileName, timeZone } from "@/lib/server/validation";

const profileFields = "user_id,time_zone,first_name,last_name";

function accountFields(user: { email?: string; user_metadata: Record<string, unknown> }) {
  return { email: user.email, needs_password: user.user_metadata.needs_password === true };
}

export function GET(request: Request) {
  return withUser(request, async (db, user) => {
    const profile = dbData(await db.from("profiles").select(profileFields).eq("user_id", user.id).single());
    return json({ ...profile, ...accountFields(user) });
  });
}

export function PATCH(request: Request) {
  return withUser(request, async (db, user) => {
    const input = await body(request, z.union([
      z.strictObject({ time_zone: timeZone }),
      z.strictObject({ first_name: profileName, last_name: profileName }),
    ]));
    const profile = "time_zone" in input
      ? dbData(await db.rpc("calendar_set_time_zone", { p_time_zone: input.time_zone }))
      : dbData(await db.from("profiles").update(input).eq("user_id", user.id).select(profileFields).single());
    return json({ ...profile, ...accountFields(user) });
  });
}

export function PUT(request: Request) {
  return withUser(request, async (db) => {
    const { password } = await body(request, z.strictObject({ password: newPassword }));
    const { error } = await db.auth.updateUser({ password, data: { needs_password: false } });
    checkAuthError(error);
    return noContent();
  });
}
