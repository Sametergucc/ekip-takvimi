import { body, dbData, json, validated, withUser } from "@/lib/server/api";
import { requireTeamMembership } from "@/lib/server/team-membership";
import { hackathonCreate, id } from "@/lib/server/validation";

type Params = RouteContext<"/api/teams/[teamId]/hackathons">;

export function GET(request: Request, { params }: Params) {
  return withUser(request, async (db, user) => {
    const teamId = validated(id, (await params).teamId);
    await requireTeamMembership(db, teamId, user.id);
    return json(dbData(await db.from("team_hackathons").select()
      .eq("team_id", teamId).order("application_deadline").order("submission_deadline").order("id")));
  });
}

export function POST(request: Request, { params }: Params) {
  return withUser(request, async (db, user) => {
    const teamId = validated(id, (await params).teamId);
    await requireTeamMembership(db, teamId, user.id);
    const { note, application_url, ...fields } = await body(request, hackathonCreate);
    const record = dbData(await db.from("team_hackathons").insert({
      ...fields, team_id: teamId, note: note || null, application_url: application_url ?? null,
    }).select().single());
    return json(record, 201);
  });
}
