import { z } from "zod";
import { ApiError, body, dbData, json, noContent, validated, withUser } from "@/lib/server/api";
import { noteColumns, noteUpdate } from "@/lib/server/personal-notes";
import type { DatabaseClient } from "@/lib/server/supabase";
import { requireTeamMembership } from "@/lib/server/team-membership";
import { id, version } from "@/lib/server/validation";

type Params = RouteContext<"/api/personal-notes/[noteId]">;
const deletion = z.strictObject({ version });

async function missingOrChanged(db: DatabaseClient, owner: string, note: string): Promise<never> {
  const existing = dbData(await db.from("personal_notes").select("id")
    .eq("owner_id", owner).eq("id", note).maybeSingle());
  if (!existing) throw new ApiError(404, "not_found");
  throw new ApiError(409, "note_version_conflict");
}

export function PUT(request: Request, { params }: Params) {
  return withUser(request, async (db, user) => {
    const noteId = validated(id, (await params).noteId);
    const { version: current, ...fields } = await body(request, noteUpdate);
    if (fields.team_id) await requireTeamMembership(db, fields.team_id, user.id);
    const note = dbData(await db.from("personal_notes").update({
      ...fields, updated_at: new Date().toISOString(), version: current + 1,
    }).eq("owner_id", user.id).eq("id", noteId).eq("version", current).select(noteColumns).maybeSingle());
    if (!note) return missingOrChanged(db, user.id, noteId);
    return json(note);
  });
}

export function DELETE(request: Request, { params }: Params) {
  return withUser(request, async (db, user) => {
    const noteId = validated(id, (await params).noteId);
    const { version: current } = await body(request, deletion);
    const deleted = dbData(await db.from("personal_notes").delete()
      .eq("owner_id", user.id).eq("id", noteId).eq("version", current).select("id").maybeSingle());
    if (!deleted) return missingOrChanged(db, user.id, noteId);
    return noContent();
  });
}
