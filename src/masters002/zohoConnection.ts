/** MASTERS002B: personal Zoho connection boundary.
 * Only technical connection metadata belongs in GO IRL. Client records stay
 * on the master's device or inside the master's personal Zoho account.
 */
export type Masters002ZohoConnection = Readonly<{
  provider: "zoho";
  status: "disconnected" | "connected";
  accountId?: string;
  organizationId?: string;
  contactsUrl?: string;
  connectedAt?: string;
}>;

const STORAGE_KEY = "go-irl:masters002:zoho-connection:v1";

export const masters002ZohoStorageKey = STORAGE_KEY;

export const createMasters002ZohoAuthorizationUrl = (input: {
  authorizationEndpoint: string;
  clientId: string;
  redirectUri: string;
  state: string;
  scope?: string;
}): string => {
  const url = new URL(input.authorizationEndpoint);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", input.state);
  url.searchParams.set("access_type", "offline");
  if (input.scope) url.searchParams.set("scope", input.scope);
  return url.toString();
};

export const readMasters002ZohoConnection = (
  storage: Pick<Storage, "getItem"> = localStorage,
): Masters002ZohoConnection => {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) || "null");
    if (!parsed || typeof parsed !== "object") return { provider: "zoho", status: "disconnected" };
    const value = parsed as Record<string, unknown>;
    if (value.provider !== "zoho" || !["connected", "disconnected"].includes(String(value.status))) return { provider: "zoho", status: "disconnected" };
    return value as Masters002ZohoConnection;
  } catch {
    return { provider: "zoho", status: "disconnected" };
  }
};

export const saveMasters002ZohoConnection = (
  connection: Masters002ZohoConnection,
  storage: Pick<Storage, "setItem"> = localStorage,
): void => {
  if (connection.provider !== "zoho") throw new Error("masters002_invalid_zoho_provider");
  storage.setItem(STORAGE_KEY, JSON.stringify(connection));
};

export const disconnectMasters002Zoho = (
  storage: Pick<Storage, "setItem"> = localStorage,
): Masters002ZohoConnection => {
  const disconnected: Masters002ZohoConnection = { provider: "zoho", status: "disconnected" };
  saveMasters002ZohoConnection(disconnected, storage);
  return disconnected;
};
