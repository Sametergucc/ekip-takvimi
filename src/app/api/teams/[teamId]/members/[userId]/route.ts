import { dbData, noContent, validated, withUser } from "@/lib/server/api";
import { id } from "@/lib/server/validation";

export function DELETE(request: Request, { params }: RouteContext<"/api/teams/[teamId]/members/[userId]">) {
  return withUser(request, async (db) => {
    const { teamId, userId } = await params;
    dbData(await db.rpc("calendar_remove_member", { p_team: validated(id, teamId), p_member: validated(id, userId) }));
    return noContent();
  });
}
