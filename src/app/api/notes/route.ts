import { dbData, json, withUser } from "@/lib/server/api";

export function GET(request: Request) {
  return withUser(request, async (db) => json(dbData(await db.rpc("calendar_list_notes"))));
}
