import { dbData, json, withUser } from "@/lib/server/api";

export function GET(request: Request) {
  return withUser(request, async (db) => {
    const events = dbData(await db.from("events").select("*,teams(name)")
      .not("planning_minutes", "is", null).order("created_at").order("id"));
    return json((events ?? []).map(({ teams, ...event }) => ({ ...event, team_name: teams?.name ?? null })));
  });
}
