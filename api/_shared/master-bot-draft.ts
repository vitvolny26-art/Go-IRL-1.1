import type { MasterIntakeRecord } from "./master-bot-intake.js";
import { parseBeautyMasterPriceDraft, type DraftPriceRow } from "../../src/admin/beautyMasterPriceDraft.js";

export const masterDraftKeyPattern = /^master:\d+$/u;
const addressLabel = /^(?:адрес|адреса|adresa)\s*:\s*(.*)$/iu;

export type LocalPrivateDraft = {
  sourceKey: string;
  priceText: string;
  exactAddress: string | null;
  issues: string[];
  status: "needs_review";
};

export function buildLocalPrivateDraft(record: MasterIntakeRecord): LocalPrivateDraft | null {
  // The text-only trial has no media processing or external URL fetching.
  if (record.kind !== "text" || !masterDraftKeyPattern.test(record.key)) return null;
  const lines = record.text.split(/\r\n|\n|\r/u).filter((line) => line.trim());
  const addressLines = lines.flatMap((line) => {
    const match = addressLabel.exec(line.trim());
    return match ? [match[1].trim()] : [];
  });
  const priceText = lines.filter((line) => !addressLabel.test(line.trim())).join("\n");
  const candidateAddress = addressLines.length === 1 ? addressLines[0] : "";
  const exactAddress = candidateAddress && candidateAddress.length <= 300 && !/\p{Cc}/u.test(candidateAddress)
    ? candidateAddress : null;
  const issues: string[] = [];
  if (!exactAddress) issues.push(addressLines.length > 1 ? "address_ambiguous" : "address_missing_or_invalid");
  if (!priceText) issues.push("price_missing");
  else {
    try {
      if (parseBeautyMasterPriceDraft(priceText, "text").some((r) => r.issues.length)) issues.push("price_needs_review");
    } catch { issues.push("price_invalid"); }
  }
  return { sourceKey: record.key, priceText, exactAddress, issues, status: "needs_review" };
}

/** Uses the existing reviewer parser. Address is deliberately not in this projection. */
export function priceRowsForExistingReview(draft: LocalPrivateDraft): DraftPriceRow[] {
  return parseBeautyMasterPriceDraft(draft.priceText, "text");
}
