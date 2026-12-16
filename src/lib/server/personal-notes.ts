import { z } from "zod";
import { noteContentLimit, noteSections, noteTitleLimit } from "@/lib/personal-notes";
import { id, version } from "./validation";

export const noteColumns = "id,owner_id,team_id,section,title,content,updated_at,version";

const noteFields = {
  section: z.enum(noteSections),
  title: z.string().trim().max(noteTitleLimit),
  content: z.string().trim().min(1, "Notunu yaz.").max(noteContentLimit),
  team_id: id.nullable().optional(),
};

export const noteCreate = z.strictObject({ id, ...noteFields });
export const noteUpdate = z.strictObject({ version, ...noteFields });
