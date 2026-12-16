import { ApiError, dbData } from "./api";
import type { DatabaseClient } from "./supabase";

export async function requireTeamMembership(db: DatabaseClient, teamId: string, userId: string) {
  const membership = dbData(await db.from("team_members").select("team_id")
    .eq("team_id", teamId).eq("user_id", userId).maybeSingle());
  if (!membership) throw new ApiError(403, "forbidden");
}
