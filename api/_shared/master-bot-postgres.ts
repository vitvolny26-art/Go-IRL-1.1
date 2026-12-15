import { createHmac } from "node:crypto";
import { buildLocalPrivateDraft, masterDraftKeyPattern, type LocalPrivateDraft } from "./master-bot-draft.js";
import type { IntakeRepository, MasterIntakeRecord } from "./master-bot-intake.js";

type Value = string | number;
export interface MasterDraftSqlClient {
  query(sql: string, values: Value[]): Promise<{ rows: Record<string, unknown>[] }>;
}

const table = "go_irl_master001_private.drafts";
const validOwner = (ownerId: number) => Number.isSafeInteger(ownerId) && ownerId > 0;

/**
 * Unrouted backend adapter. The caller must bind ownerId to verified identity,
 * never an HTTP parameter. It takes an explicit private SQL client and secret.
 */
export class PostgresMasterDraftStore implements IntakeRepository {
  readonly #sql: MasterDraftSqlClient;
  readonly #botScope: string;
  readonly #hashKey: Buffer;

  constructor(options: { sql: MasterDraftSqlClient; botScope: string; hashKey: Uint8Array }) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/u.test(options.botScope) || options.hashKey.byteLength < 32) {
      throw new Error("master_draft_configuration_invalid");
    }
    this.#sql = options.sql;
    this.#botScope = options.botScope;
    this.#hashKey = Buffer.from(options.hashKey);
  }

  #fingerprint(sourceKey: string): string {
    if (!masterDraftKeyPattern.test(sourceKey)) throw new Error("master_draft_key_invalid");
    return createHmac("sha256", this.#hashKey)
      .update("master001\u0000").update(this.#botScope).update("\u0000").update(sourceKey).digest("hex");
  }

  async accept(record: MasterIntakeRecord): Promise<boolean> {
    const draft = buildLocalPrivateDraft(record);
    if (!draft || record.senderId !== record.chatId || !validOwner(record.senderId)) {
      throw new Error("master_draft_intake_out_of_scope");
    }
    const result = await this.#sql.query(
      `INSERT INTO ${table} (fingerprint, owner_id, payload) VALUES ($1, $2, $3::jsonb)
        ON CONFLICT (fingerprint) DO NOTHING RETURNING fingerprint`,
      [this.#fingerprint(record.key), record.senderId, JSON.stringify(draft)],
    );
    return result.rows.length === 1;
  }

  async readForVerifiedOwner(ownerId: number, sourceKey: string): Promise<LocalPrivateDraft | null> {
    if (!validOwner(ownerId) || !masterDraftKeyPattern.test(sourceKey)) return null;
    const result = await this.#sql.query(
      `SELECT payload FROM ${table} WHERE fingerprint = $1 AND owner_id = $2 AND discarded_at IS NULL`,
      [this.#fingerprint(sourceKey), ownerId],
    );
    const value = result.rows[0]?.payload;
    if (value === undefined) return null;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("master_draft_invalid_row");
    const draft = value as Partial<LocalPrivateDraft>;
    if (draft.status !== "needs_review" || draft.sourceKey !== sourceKey || typeof draft.priceText !== "string"
      || (draft.exactAddress !== null && typeof draft.exactAddress !== "string")
      || !Array.isArray(draft.issues) || draft.issues.some((issue) => typeof issue !== "string")) {
      throw new Error("master_draft_invalid_row");
    }
    return { sourceKey, status: "needs_review", priceText: draft.priceText, exactAddress: draft.exactAddress, issues: draft.issues };
  }

  async discardForVerifiedOwner(ownerId: number, sourceKey: string): Promise<boolean> {
    if (!validOwner(ownerId) || !masterDraftKeyPattern.test(sourceKey)) return false;
    const result = await this.#sql.query(
      `UPDATE ${table} SET owner_id = NULL, payload = NULL, discarded_at = CURRENT_TIMESTAMP
        WHERE fingerprint = $1 AND owner_id = $2 AND discarded_at IS NULL RETURNING fingerprint`,
      [this.#fingerprint(sourceKey), ownerId],
    );
    return result.rows.length === 1;
  }
}
