import { z } from "zod";
import { body, dbData, json, withUser } from "@/lib/server/api";
import { teamCode } from "@/lib/server/validation";

export function POST(request: Request) {
  return withUser(request, async (db) => {
    const { code } = await body(request, z.strictObject({ code: teamCode }));
    return json(dbData(await db.rpc("calendar_join_team", { p_code: code })));
  });
}
