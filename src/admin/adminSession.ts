import { getCurrentAuthSession, initializeTrustedAuth, refreshTrustedAuth } from "../authSession";

export type VerifiedAdminRole = "admin" | "superadmin";
export type AdminRoute = "login" | "panel" | "denied" | null;
type FetchLike = typeof fetch;
type AuthIdentityLike = { accessToken?: string; source?: string } | null;
type AdminSessionAuthDependencies = {
  current: () => AuthIdentityLike;
  initialize: () => Promise<AuthIdentityLike>;
  refresh: () => Promise<AuthIdentityLike>;
};

const productionAuthDependencies: AdminSessionAuthDependencies = {
  current: getCurrentAuthSession,
  initialize: initializeTrustedAuth,
  refresh: refreshTrustedAuth,
};

export const resolveAdminRoute = (pathname: string): AdminRoute => {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/admin/login") return "login";
  if (normalized === "/admin/access-denied") return "denied";
  if (normalized === "/admin" || normalized.startsWith("/admin/")) return "panel";
  return null;
};

export const adminRedirectForAuthorization = (authorized: boolean) =>
  authorized ? "/admin" : "/admin/access-denied";

const requestAdminSessionResponse = async (accessToken: string, fetcher: FetchLike) => {
  if (!accessToken.trim()) return null;
  try {
    return await fetcher("/api/admin/session", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
    });
  } catch {
    return null;
  }
};

export const requestAdminSession = async (accessToken: string, fetcher: FetchLike = fetch) =>
  Boolean((await requestAdminSessionResponse(accessToken, fetcher))?.ok);

const verifyCurrentAdminResponse = async (
  fetcher: FetchLike = fetch,
  auth: AdminSessionAuthDependencies = productionAuthDependencies,
) => {
  const identity = await auth.initialize();
  // Never fall back to an old browser account if current Telegram authentication failed.
  const session = identity && (identity.source === "trusted-telegram" || identity.source === "trusted-provider")
    ? identity
    : null;
  if (!session?.accessToken) return null;

  const initialResponse = await requestAdminSessionResponse(session.accessToken, fetcher);
  if (initialResponse?.ok) return initialResponse;
  if (initialResponse?.status !== 401 && initialResponse?.status !== 403) return null;

  const refreshed = await auth.refresh();
  return refreshed?.source === "trusted-telegram" && refreshed.accessToken
    ? requestAdminSessionResponse(refreshed.accessToken, fetcher)
    : null;
};

export const verifyCurrentAdminSession = async (
  fetcher: FetchLike = fetch,
  auth: AdminSessionAuthDependencies = productionAuthDependencies,
) => Boolean((await verifyCurrentAdminResponse(fetcher, auth))?.ok);

// Use the role returned by the authorized server response, never a browser role hint.
export const verifyCurrentAdminRole = async (
  fetcher: FetchLike = fetch,
  auth: AdminSessionAuthDependencies = productionAuthDependencies,
): Promise<VerifiedAdminRole | null> => {
  const response = await verifyCurrentAdminResponse(fetcher, auth);
  if (!response?.ok) return null;
  try {
    const data = await response.json() as { authorized?: unknown; user?: { role?: unknown } };
    const role = data.user?.role;
    return data.authorized === true && (role === "admin" || role === "superadmin") ? role : null;
  } catch { return null; }
};
