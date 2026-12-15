export const master001TestReviewPath = "/api/admin/master001/test-draft";
export type Master001ReviewDraft = {
  status: "needs_review";
  priceText: string;
  exactAddress: string | null;
  issues: string[];
};
export const isMaster001DraftKey = (value: unknown): value is string =>
  typeof value === "string" && /^master:\d{1,16}$/u.test(value);

export function isMaster001ReviewDraft(input: unknown): input is Master001ReviewDraft {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const draft = input as Partial<Master001ReviewDraft>;
  return draft.status === "needs_review" && typeof draft.priceText === "string" && draft.priceText.length <= 12000
    && (draft.exactAddress === null || (typeof draft.exactAddress === "string" && draft.exactAddress.length <= 300))
    && Array.isArray(draft.issues) && draft.issues.length <= 8 && draft.issues.every((s) => typeof s === "string" && s.length <= 100);
}

/** TEST client only. Explicit bearer, fixed same-origin destination, no cookies or persistent browser state. */
export async function loadMaster001TestDraft(sourceKey: string, token: string, fetcher: typeof fetch = fetch): Promise<Master001ReviewDraft> {
  if (!isMaster001DraftKey(sourceKey) || !token.trim()) throw Error("master001_review_input_invalid");
  const response = await fetcher(master001TestReviewPath, {
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    headers: {"content-type": "application/json", authorization: `Bearer ${token}`},
    body: JSON.stringify({sourceKey}),
  });
  if (!response.ok) throw Error(`master001_review_${response.status}`);
  const body: unknown = await response.json();
  if (!isMaster001ReviewDraft(body)) throw Error("master001_review_invalid_response");
  return {status: body.status, priceText: body.priceText, exactAddress: body.exactAddress, issues: body.issues};
}
