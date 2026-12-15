import { createClient } from "@supabase/supabase-js";
import { readEnv, requireEnv } from "./env.js";

export function getPublicSupabaseClient() {
  const key = readEnv("SUPABASE_PUBLISHABLE_KEY") || requireEnv("VITE_SUPABASE_PUBLISHABLE_KEY");
  const url = readEnv("SUPABASE_URL") || requireEnv("VITE_SUPABASE_URL");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
