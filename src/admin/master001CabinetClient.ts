import { isMaster001DraftKey, isMaster001ReviewDraft, type Master001ReviewDraft } from "./master001TestDraftContract";

type Action = {action:"master001_review_status"} | {action:"master001_review_draft";sourceKey:string};
export type Master001CabinetStatus = {enabled:true;expiresAtMs:number};

async function cabinetRequest(action: Action, token: string, signal?: AbortSignal, fetcher: typeof fetch = fetch) {
  if (!token.trim()) throw Error("master001_review_input_invalid");
  const response = await fetcher("/api/admin/session",{
    method:"POST",credentials:"omit",cache:"no-store",redirect:"error",signal,
    headers:{"content-type":"application/json",authorization:`Bearer ${token}`},
    body:JSON.stringify(action),
  });
  if (!response.ok) throw Error(`master001_review_${response.status}`);
  return await response.json() as unknown;
}

export async function master001Status(token: string, signal?: AbortSignal): Promise<Master001CabinetStatus | null> {
  const x = await cabinetRequest({action:"master001_review_status"},token,signal);
  if (!x || typeof x !== "object" || !("enabled" in x) || x.enabled !== true || !("expiresAtMs" in x) ||
    typeof x.expiresAtMs !== "number" || !Number.isSafeInteger(x.expiresAtMs) || x.expiresAtMs <= Date.now() ||
    x.expiresAtMs - Date.now() > 30 * 60 * 1000) return null;
  return {enabled:true,expiresAtMs:x.expiresAtMs};
}

export async function master001Draft(sourceKey: string, token: string, signal?: AbortSignal, fetcher?: typeof fetch): Promise<Master001ReviewDraft> {
  if (!isMaster001DraftKey(sourceKey)) throw Error("master001_review_input_invalid");
  const x = await cabinetRequest({action:"master001_review_draft",sourceKey},token,signal,fetcher);
  if (!isMaster001ReviewDraft(x)) throw Error("master001_review_invalid_response");
  return {status:x.status,priceText:x.priceText,exactAddress:x.exactAddress,issues:x.issues};
}
