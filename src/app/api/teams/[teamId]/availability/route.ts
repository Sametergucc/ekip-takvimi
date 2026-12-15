import { z } from "zod";
import { body, dbData, json, validated, withUser } from "@/lib/server/api";
import { id } from "@/lib/server/validation";

export function PATCH(request: Request, { params }: RouteContext<"/api/teams/[teamId]/availability">) {
  return withUser(request, async (db) => {
    const teamId = validated(id, (await params).teamId);
    const { share } = await body(request, z.strictObject({ share: z.boolean() }));
    return json(dbData(await db.rpc("calendar_share_availability", { p_team: teamId, p_share: share })));
  });
}
