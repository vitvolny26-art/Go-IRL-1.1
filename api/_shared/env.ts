type RuntimeGlobal = typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
};

// Only Vercel Preview is denied service-role. Local CI/VPS are not reclassified as Preview.
export const readEnv = (name: string) => {
  const runtime = (globalThis as RuntimeGlobal).process?.env;
  if (name === "SUPABASE_SERVICE_ROLE_KEY" && runtime?.VERCEL_ENV === "preview") throw new Error("preview_service_role_blocked");
  return runtime?.[name]?.trim() || "";
};

export const requireEnv = (name: string) => {
  const value = readEnv(name);
  if (!value) throw new Error(`missing_environment:${name}`);
  return value;
};
