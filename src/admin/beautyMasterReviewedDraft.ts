import { parseBeautyMasterPriceDraft, parseBeautyMasterPriceFields, type DraftPriceInputFormat, type DraftPriceRow } from './beautyMasterPriceDraft';

// Private, review-only candidate. Not a database model, authorization or RPC payload.
export type ProfileFields = { publicName: string; profession: string; description: string; publicLocation: string; exactAddress: string; hours: string; contact: string };
export type ReviewChoice = { line: number; decision: 'include' | 'exclude'; fields?: [string, string, string] };
export type ReviewInput = { draftId: string; sourceId: string; sourceName: string; format: DraftPriceInputFormat; source: string; profile: ProfileFields; decisions: ReviewChoice[] };
export type ReviewedDraft = { version: 1; draftId: string; sourceId: string; sourceName: string; profile: Record<keyof ProfileFields, string | null>; services: Array<DraftPriceRow & { itemId: string; reviewRequired: boolean; disposition: 'display-only' }>; excludedLines: number[]; unresolvedLines: number[] };
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/u;
const hasDisallowedControl = (value: string) =>
  Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return (code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31);
  });
const privateText = (value: string, limit: number): string | null => {
  if (typeof value !== 'string' || value.length > limit || hasDisallowedControl(value)) throw Error('invalid_review_text');
  return value.trim() || null;
};
const profileLimits: Record<keyof ProfileFields, number> = { publicName: 150, profession: 100, description: 4000, publicLocation: 300, exactAddress: 300, hours: 1000, contact: 500 };

/** Every imported row must be explicitly included/excluded. No silent defaults or booking conversion. */
export function buildReviewedDraft(input: ReviewInput): ReviewedDraft {
  if (!idPattern.test(input.draftId) || !idPattern.test(input.sourceId)) throw Error('invalid_review_identity');
  const sourceName = privateText(input.sourceName, 255);
  if (!sourceName) throw Error('missing_source_name');
  const profile = Object.fromEntries((Object.keys(profileLimits) as Array<keyof ProfileFields>).map(key => [key, privateText(input.profile[key], profileLimits[key])])) as ReviewedDraft['profile'];
  if (!profile.publicName || !profile.profession) throw Error('missing_profile_identity');
  const rows = parseBeautyMasterPriceDraft(input.source, input.format);
  if (rows.some(row => row.issues.includes('review_csv_format'))) throw Error('malformed_csv_source');
  const choices = new Map<number, ReviewChoice>();
  const sourceLines = new Set(rows.map(row => row.line));
  for (const choice of input.decisions) {
    if (!sourceLines.has(choice.line) || choices.has(choice.line) || !['include','exclude'].includes(choice.decision)) throw Error('invalid_review_choice');
    if (choice.fields && (choice.fields.length !== 3 || choice.fields.some(field => typeof field !== 'string' || field.length > 2000 || hasDisallowedControl(field)))) throw Error('invalid_review_fields');
    choices.set(choice.line, choice);
  }
  const result: ReviewedDraft = {version:1,draftId:input.draftId,sourceId:input.sourceId,sourceName,profile,services:[],excludedLines:[],unresolvedLines:[]};
  for (const original of rows) {
    const choice = choices.get(original.line);
    if (!choice) {result.unresolvedLines.push(original.line);continue;}
    if (choice.decision === 'exclude') {result.excludedLines.push(original.line);continue;}
    const row = choice.fields ? parseBeautyMasterPriceFields(choice.fields,original.source,original.line) : original;
    if (!row.name) {result.unresolvedLines.push(row.line);continue;}
    result.services.push({...row,itemId:`${input.draftId}:${input.sourceId}:${row.line}`,reviewRequired:row.issues.length>0,disposition:'display-only'});
  }
  return result;
}
/** Safe boundary for future P2: no guest projection or canonical booking/RPC payload is created. */
export function requireReviewedRows(draft: ReviewedDraft): ReviewedDraft {
  if (draft.unresolvedLines.length) throw Error('unreviewed_rows');
  return structuredClone(draft);
}
