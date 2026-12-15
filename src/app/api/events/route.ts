import { startOfDate } from "@/lib/dates";
import { ApiError, body, dbData, json, validated, withUser } from "@/lib/server/api";
import { eventArgs, eventCreate, listQuery } from "@/lib/server/validation";

export function GET(request: Request) {
  return withUser(request, async (db, user) => {
    const query = validated(listQuery, Object.fromEntries(new URL(request.url).searchParams));
    const profile = query.time_zone ? null : dbData(await db.from("profiles").select("time_zone").eq("user_id", user.id).maybeSingle());
    const zone = query.time_zone ?? profile?.time_zone;
    if (!zone) throw new ApiError(404, "not_found");
    const events = dbData(await db.rpc("calendar_list_events", {
      p_from: query.from,
      p_to: query.to,
      p_from_instant: startOfDate(query.from, zone),
      p_to_instant: startOfDate(query.to, zone),
      p_view: query.view,
      p_team: query.team_id ?? null,
    }));
    return json(events);
  });
}

export function POST(request: Request) {
  return withUser(request, async (db) => {
    const input = await body(request, eventCreate);
    const event = dbData(await db.rpc("calendar_create_event", {
      ...eventArgs(input), p_team: input.team_id ?? null, p_is_task: input.is_task,
    }));
    return json(event, 201);
  });
}
