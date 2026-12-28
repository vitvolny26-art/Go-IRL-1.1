import { sanitizePublishedBeautyContacts, type PublishedBeautyContact } from "../../src/beauty/beautyPublishedContacts.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type ContactOwner = Readonly<{ userKey: string; token?: string }>;
export type ContactPublicationDependencies = {
  authenticate: (request: Request) => Promise<ContactOwner | null>;
  isCurrentOwner: (profileId: string, owner: ContactOwner) => Promise<boolean>;
  replacePublished: (profileId: string, contacts: readonly PublishedBeautyContact[]) => Promise<void>;
  readPublished: (profileId: string) => Promise<readonly PublishedBeautyContact[]>;
};
const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

/** Transport-independent contract. Production adapters MUST verify auth and ownership server-side. */
export async function handleBeautyContactPublication(request: Request, dependencies: ContactPublicationDependencies): Promise<Response> {
  const profileId = new URL(request.url).searchParams.get("profileId") || "";
  if (!uuid.test(profileId)) return respond(400, { error: "invalid_profile_id" });
  if (request.method === "GET") {
    try {
      return respond(200, { contacts: sanitizePublishedBeautyContacts(await dependencies.readPublished(profileId)) });
    } catch { return respond(503, { error: "unavailable" }); }
  }
  if (request.method !== "PUT") return respond(405, { error: "method_not_allowed" });
  try {
    const owner = await dependencies.authenticate(request);
    if (!owner?.userKey) return respond(401, { error: "unauthorized" });
    if (!await dependencies.isCurrentOwner(profileId, owner)) return respond(403, { error: "forbidden" });
    const raw = await request.text();
    if (raw.length > 4096) return respond(413, { error: "payload_too_large" });
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return respond(400, { error: "invalid_json" }); }
    if (!Array.isArray(parsed) || parsed.length > 6) return respond(400, { error: "invalid_contacts" });
    // Do not accept extra fields: only the exact public snapshot may cross the store boundary.
    if (parsed.some(entry => !entry || typeof entry !== "object" || Array.isArray(entry) ||
      Object.keys(entry).sort().join(",") !== "channel,href")) return respond(400, { error: "invalid_contacts" });
    const contacts = sanitizePublishedBeautyContacts(parsed);
    if (contacts.length !== parsed.length) return respond(400, { error: "invalid_contacts" });
    // Replacement snapshot: absent channels are revoked, including empty array.
    await dependencies.replacePublished(profileId, contacts);
    return respond(200, { contacts });
  } catch { return respond(503, { error: "publication_failed" }); }
}
