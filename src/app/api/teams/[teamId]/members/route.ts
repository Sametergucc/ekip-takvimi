import { dbData, json, validated, withUser } from "@/lib/server/api";
import { id } from "@/lib/server/validation";

export function GET(request: Request, { params }: RouteContext<"/api/teams/[teamId]/members">) {
  return withUser(request, async (db) => {
    const team = validated(id, (await params).teamId);
    return json(dbData(await db.rpc("calendar_team_members", { p_team: team })));
  });
}
