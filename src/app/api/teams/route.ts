import { z } from "zod";
import { body, dbData, json, withUser } from "@/lib/server/api";
import type { Team } from "@/lib/contracts";

export function GET(request: Request) {
  return withUser(request, async (db) => {
    const rows = dbData(await db.from("teams")
      .select("id,name,created_at,team_members!inner(role)").order("name"));
    const teams: Team[] = (rows ?? []).map(({ team_members: memberships, ...team }) => ({
      ...team, role: memberships[0].role as Team["role"],
    }));
    return json(teams);
  });
}

export function POST(request: Request) {
  return withUser(request, async (db) => {
    const { name } = await body(request, z.strictObject({ name: z.string().trim().min(1).max(120) }));
    const team = dbData(await db.rpc("calendar_create_team_with_code", { p_name: name }));
    return json({ ...team, role: "admin" }, 201);
  });
}
