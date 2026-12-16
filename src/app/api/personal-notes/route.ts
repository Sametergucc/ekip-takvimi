import { ApiError, body, dbData, json, withUser } from "@/lib/server/api";
import { noteColumns, noteCreate } from "@/lib/server/personal-notes";

export function GET(request: Request) {
  return withUser(request, async (db, user) => json(dbData(await db.from("personal_notes").select(noteColumns)
    .eq("owner_id", user.id).order("updated_at", { ascending: false }).order("id"))));
}

export function POST(request: Request) {
  return withUser(request, async (db, user) => {
    const input = await body(request, noteCreate);
    const inserted = dbData(await db.from("personal_notes").upsert({ ...input, owner_id: user.id }, {
      onConflict: "id", ignoreDuplicates: true,
    }).select(noteColumns).maybeSingle());
    if (inserted) return json(inserted, 201);

    // A retry can arrive after the first response was lost.
    const existing = dbData(await db.from("personal_notes").select(noteColumns)
      .eq("owner_id", user.id).eq("id", input.id).maybeSingle());
    if (!existing || existing.title !== input.title || existing.content !== input.content || existing.section !== input.section) {
      throw new ApiError(409, "note_version_conflict");
    }
    return json(existing, 201);
  });
}
