import { randomBytes } from "node:crypto";
import { z } from "zod";
import { ApiError, api, body, checkAuthError, json, noContent } from "@/lib/server/api";
import { email, newPassword, profileName } from "@/lib/server/validation";

const credentials = z.strictObject({ email, password: z.string().min(1).max(256) });

export function POST(request: Request, { params }: RouteContext<"/api/auth/[action]">) {
  return api(request, async (db) => {
    const { action } = await params;
    if (action === "sign-out") {
      const { error } = await db.auth.signOut({ scope: "local" });
      if (error?.name !== "AuthSessionMissingError") checkAuthError(error);
      return noContent();
    }
    if (action !== "sign-up" && action !== "sign-in") throw new ApiError(404, "not_found");

    if (action === "sign-up") {
      const signup = z.union([
        z.strictObject({ email, first_name: profileName, last_name: profileName, password: newPassword.optional() }),
        z.strictObject({ email, password: newPassword }),
      ]);
      const input = await body(request, signup);
      const names = "first_name" in input ? { first_name: input.first_name, last_name: input.last_name } : {};
      const { data, error } = await db.auth.signUp({
        email: input.email,
        password: input.password ?? randomBytes(32).toString("base64url") + "a1!",
        options: { data: { ...names, needs_password: !input.password } },
      });
      checkAuthError(error);
      if (!data.session) throw new ApiError(503, "signup_unavailable");
      return json({ authenticated: true }, 201);
    }

    const { error } = await db.auth.signInWithPassword(await body(request, credentials));
    checkAuthError(error);
    return json({ authenticated: true });
  });
}
