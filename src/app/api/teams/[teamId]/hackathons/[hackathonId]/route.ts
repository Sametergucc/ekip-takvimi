import { z } from "zod";
import { ApiError, body, dbData, json, noContent, validated, withUser } from "@/lib/server/api";
import { requireTeamMembership } from "@/lib/server/team-membership";
import type { DatabaseClient } from "@/lib/server/supabase";
import { hackathonUpdate, id, version } from "@/lib/server/validation";

type Params = RouteContext<"/api/teams/[teamId]/hackathons/[hackathonId]">;
const ids = z.object({ teamId: id, hackathonId: id });
const deletion = z.strictObject({ version });

async function missingOrChanged(db: DatabaseClient, teamId: string, hackathonId: string): Promise<never> {
  const existing = dbData(await db.from("team_hackathons").select("id")
    .eq("team_id", teamId).eq("id", hackathonId).maybeSingle());
  if (!existing) throw new ApiError(404, "not_found");
  throw new ApiError(409, "hackathon_version_conflict");
}

export function PUT(request: Request, { params }: Params) {
  return withUser(request, async (db, user) => {
    const { teamId, hackathonId } = validated(ids, await params);
    await requireTeamMembership(db, teamId, user.id);
    const { version: current, note, application_url, ...fields } = await body(request, hackathonUpdate);
    const record = dbData(await db.from("team_hackathons").update({
      ...fields, note: note || null, application_url: application_url ?? null,
    }).eq("team_id", teamId).eq("id", hackathonId).eq("version", current).select().maybeSingle());
    if (!record) return missingOrChanged(db, teamId, hackathonId);
    return json(record);
  });
}

export function DELETE(request: Request, { params }: Params) {
  return withUser(request, async (db, user) => {
    const { teamId, hackathonId } = validated(ids, await params);
    await requireTeamMembership(db, teamId, user.id);
    const { version: current } = await body(request, deletion);
    const record = dbData(await db.from("team_hackathons").delete()
      .eq("team_id", teamId).eq("id", hackathonId).eq("version", current).select("id").maybeSingle());
    if (!record) return missingOrChanged(db, teamId, hackathonId);
    return noContent();
  });
}
