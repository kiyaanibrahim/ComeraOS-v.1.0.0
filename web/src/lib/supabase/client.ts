import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { isPreviewPath } from "@/lib/desk-path";
import { createPreviewClient } from "@/lib/preview/client";

export function createClient() {
  if (typeof window !== "undefined" && isPreviewPath(window.location.pathname)) {
    return createPreviewClient() as unknown as ReturnType<typeof createBrowserClient<Database>>;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

  return createBrowserClient<Database>(url, key);
}

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}
