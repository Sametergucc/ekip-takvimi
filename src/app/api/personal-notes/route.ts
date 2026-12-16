import { ApiError, body, dbData, json, validated, withUser } from "@/lib/server/api";
import { noteColumns, noteCreate } from "@/lib/server/personal-notes";
import { requireTeamMembership } from "@/lib/server/team-membership";
import { id } from "@/lib/server/validation";

export function GET(request: Request) {
  return withUser(request, async (db, user) => {
    const teamId = validated(id.nullable(), new URL(request.url).searchParams.get("team_id"));
    if (teamId) await requireTeamMembership(db, teamId, user.id);

    const notes = db.from("personal_notes").select(noteColumns);
    const scoped = teamId ? notes.eq("team_id", teamId) : notes.is("team_id", null).eq("owner_id", user.id);
    return json(dbData(await scoped.order("updated_at", { ascending: false }).order("id")));
  });
}

export function POST(request: Request) {
  return withUser(request, async (db, user) => {
    const input = await body(request, noteCreate);
    const teamId = input.team_id ?? null;
    if (teamId) await requireTeamMembership(db, teamId, user.id);
    const inserted = dbData(await db.from("personal_notes").upsert({ ...input, team_id: teamId, owner_id: user.id }, {
      onConflict: "id", ignoreDuplicates: true,
    }).select(noteColumns).maybeSingle());
    if (inserted) return json(inserted, 201);

    // A retry can arrive after the first response was lost.
    const existing = dbData(await db.from("personal_notes").select(noteColumns)
      .eq("owner_id", user.id).eq("id", input.id).maybeSingle());
    if (!existing || existing.title !== input.title || existing.content !== input.content || existing.section !== input.section || existing.team_id !== teamId) {
      throw new ApiError(409, "note_version_conflict");
    }
    return json(existing, 201);
  });
}
