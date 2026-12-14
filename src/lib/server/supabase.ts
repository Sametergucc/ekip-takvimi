import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function appOrigin() {
  const value = process.env.APP_ORIGIN;
  if (!value) throw new Error("APP_ORIGIN is required");
  return new URL(value).origin;
}

export async function supabaseServer() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase configuration is missing");
  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookieOptions: { httpOnly: true, secure: appOrigin().startsWith("https:"), sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => {
        for (const { name, value, options } of items) cookieStore.set(name, value, options);
      },
    },
  });
}

export type DatabaseClient = Awaited<ReturnType<typeof supabaseServer>>;
