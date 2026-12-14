import { z } from "zod";
import { ApiError, api, body, checkAuthError, json, noContent } from "@/lib/server/api";
import { email } from "@/lib/server/validation";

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

    const input = await body(request, credentials);
    if (action === "sign-up") {
      if (input.password.length < 8) throw new ApiError(400, "weak_password");
      const { data, error } = await db.auth.signUp(input);
      checkAuthError(error);
      if (!data.session) throw new ApiError(503, "signup_unavailable");
      return json({ authenticated: true }, 201);
    }

    const { error } = await db.auth.signInWithPassword(input);
    checkAuthError(error);
    return json({ authenticated: true });
  });
}
