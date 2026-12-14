import { z } from "zod";
import { body, dbData, noContent, validated, withUser } from "@/lib/server/api";

type NoteParams = RouteContext<"/api/notes/[day]">;
const date = z.iso.date().refine((value) => !value.startsWith("0000"));
const note = z.strictObject({
  text: z.string().trim().max(84),
  color: z.enum(["yellow", "pink", "mint", "sky"]).default("yellow"),
});

export function PUT(request: Request, { params }: NoteParams) {
  return withUser(request, async (db, user) => {
    const day = validated(date, (await params).day);
    const { text, color } = await body(request, note);
    dbData(await db.from("calendar_notes").upsert({ owner_id: user.id, note_date: day, note_text: text, color }));
    return noContent();
  });
}

export function DELETE(request: Request, { params }: NoteParams) {
  return withUser(request, async (db, user) => {
    const day = validated(date, (await params).day);
    dbData(await db.from("calendar_notes").delete().eq("owner_id", user.id).eq("note_date", day));
    return noContent();
  });
}
