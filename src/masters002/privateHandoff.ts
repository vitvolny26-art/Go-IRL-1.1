import type { Masters002TechnicalBooking } from './technicalBookingContract';

export type PrivateHandoff = Readonly<{ version: 1; bookingId: string; masterId: string; fullName: string; contact: string; contactBeforeConfirmation: boolean }>;
const keys = ['version','bookingId','masterId','fullName','contact','contactBeforeConfirmation'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parsePrivateHandoff(text: string): PrivateHandoff {
  if (text.length > 8192) throw Error('invalid_private_card');
  const x: unknown = JSON.parse(text);
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw Error('invalid_private_card');
  const r = x as Record<string, unknown>;
  if (Object.keys(r).length !== keys.length || keys.some(k => !Object.hasOwn(r,k)) || r.version !== 1 || typeof r.bookingId !== 'string' || !uuid.test(r.bookingId) || typeof r.masterId !== 'string' || !uuid.test(r.masterId) || typeof r.fullName !== 'string' || !r.fullName.trim() || r.fullName.length > 160 || typeof r.contact !== 'string' || !r.contact.trim() || r.contact.length > 250 || typeof r.contactBeforeConfirmation !== 'boolean') throw Error('invalid_private_card');
  return {version:1,bookingId:r.bookingId,masterId:r.masterId,fullName:r.fullName.trim(),contact:r.contact.trim(),contactBeforeConfirmation:r.contactBeforeConfirmation};
}
export const makePrivateHandoff = (card: Omit<PrivateHandoff, 'version'>) => parsePrivateHandoff(JSON.stringify({...card,version:1}));
const storageKey = (scope: string) => `go-irl:masters002:private-handoff:v1:${scope}`;
export function readPrivateHandoffs(scope: string, storage: Pick<Storage,'getItem'>): PrivateHandoff[] {
  try { const a: unknown = JSON.parse(storage.getItem(storageKey(scope)) || '[]'); return Array.isArray(a) ? a.map(x=>parsePrivateHandoff(JSON.stringify(x))) : []; } catch { return []; }
}
export function importPrivateHandoff(scope:string, text:string, owned:readonly Masters002TechnicalBooking[], storage:Pick<Storage,'getItem'|'setItem'>): PrivateHandoff {
  const card = parsePrivateHandoff(text);
  if (!owned.some(b=>b.bookingId===card.bookingId && b.masterId===card.masterId && ['pending','confirmed'].includes(b.status))) throw Error('private_card_not_owned');
  const prior = readPrivateHandoffs(scope,storage);
  const existing=prior.find(x=>x.bookingId===card.bookingId);
  if (existing && JSON.stringify(existing)!==JSON.stringify(card)) throw Error('private_card_conflict');
  if (!existing) storage.setItem(storageKey(scope),JSON.stringify([...prior,card]));
  return card;
}
export function handoffFile(card:PrivateHandoff) { return new File([JSON.stringify(card)],`go-irl-private-booking-${card.bookingId}.json`,{type:'application/json'}); }
