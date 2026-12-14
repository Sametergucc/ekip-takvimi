import { z } from "zod";
import { body, dbData, json, withUser } from "@/lib/server/api";
import { timeZone } from "@/lib/server/validation";

export function GET(request: Request) {
  return withUser(request, async (db, user) => {
    const profile = dbData(await db.from("profiles").select("user_id,time_zone").eq("user_id", user.id).single());
    return json({ ...profile, email: user.email });
  });
}

export function PATCH(request: Request) {
  return withUser(request, async (db, user) => {
    const input = await body(request, z.strictObject({ time_zone: timeZone }));
    const profile = dbData(await db.rpc("calendar_set_time_zone", { p_time_zone: input.time_zone }));
    return json({ ...profile, email: user.email });
  });
}
