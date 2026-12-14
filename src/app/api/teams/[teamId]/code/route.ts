import { dbData, json, validated, withUser } from "@/lib/server/api";
import { id } from "@/lib/server/validation";

export function POST(request: Request, { params }: RouteContext<"/api/teams/[teamId]/code">) {
  return withUser(request, async (db) => {
    const teamId = validated(id, (await params).teamId);
    return json(dbData(await db.rpc("calendar_rotate_team_code", { p_team: teamId })), 201);
  });
}
