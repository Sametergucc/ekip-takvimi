import { dbData, json, validated, withUser } from "@/lib/server/api";
import { availabilityQuery, id } from "@/lib/server/validation";

export function GET(request: Request, { params }: RouteContext<"/api/events/[eventId]/availability">) {
  return withUser(request, async (db) => {
    const eventId = validated(id, (await params).eventId);
    const query = validated(availabilityQuery, Object.fromEntries(new URL(request.url).searchParams));
    return json(dbData(await db.rpc("calendar_suggest_slots", {
      p_event: eventId, p_from: query.from, p_time_zone: query.time_zone,
    })));
  });
}
