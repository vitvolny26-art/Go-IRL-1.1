import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "./env.js";

export function getPublicSupabaseClient() {
  const key = requireEnv("SUPABASE_PUBLISHABLE_KEY");
  return createClient(requireEnv("SUPABASE_URL"), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
