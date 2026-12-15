import { z } from "zod";
import { ApiError, body, dbData, json, noContent, validated, withUser } from "@/lib/server/api";
import { eventArgs, eventUpdate, id, version } from "@/lib/server/validation";

type Context = RouteContext<"/api/events/[eventId]">;

export function GET(request: Request, { params }: Context) {
  return withUser(request, async (db) => {
    const eventId = validated(id, (await params).eventId);
    const event = dbData(await db.from("events").select("*").eq("id", eventId).maybeSingle());
    if (!event) throw new ApiError(404, "not_found");
    return json(event);
  });
}

export function PUT(request: Request, { params }: Context) {
  return withUser(request, async (db) => {
    const eventId = validated(id, (await params).eventId);
    const input = await body(request, eventUpdate);
    return json(dbData(await db.rpc("calendar_update_event", {
      ...eventArgs(input), p_event: eventId, p_version: input.version,
    })));
  });
}

export function PATCH(request: Request, { params }: Context) {
  return withUser(request, async (db) => {
    const eventId = validated(id, (await params).eventId);
    const input = await body(request, z.strictObject({ version, completed: z.boolean() }));
    return json(dbData(await db.rpc("calendar_complete_task", {
      p_event: eventId, p_version: input.version, p_completed: input.completed,
    })));
  });
}

export function DELETE(request: Request, { params }: Context) {
  return withUser(request, async (db) => {
    const eventId = validated(id, (await params).eventId);
    const input = await body(request, z.strictObject({ version }));
    dbData(await db.rpc("calendar_delete_event", { p_event: eventId, p_version: input.version }));
    return noContent();
  });
}
