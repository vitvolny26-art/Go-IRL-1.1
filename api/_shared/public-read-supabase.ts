import { createClient } from "@supabase/supabase-js";
import { readEnv, requireEnv } from "./env.js";

export function getPublicSupabaseClient() {
  const key = readEnv("SUPABASE_PUBLISHABLE_KEY") || requireEnv("VITE_SUPABASE_PUBLISHABLE_KEY");
  return createClient(requireEnv("SUPABASE_URL"), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
