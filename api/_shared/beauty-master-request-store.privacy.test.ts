import { describe, expect, it } from "vitest";
import { normalizeBeautyMasterRequest, parseBeautyMasterRequestSheetValues } from "./beauty-master-request-store.js";

const requestId = "GROOMING018-1a660ff7-cdd8-4063-90a0-0d9ab10a0ebf";

describe("Owner CRM privacy contract", () => {
  it("redacts legacy payloads even when the upstream sends confidential JSON", () => {
    const row = normalizeBeautyMasterRequest({
      requestId, status: "new", submittedAt: "2026-12-28",
      sourceLanguage: "cs", profession: "tattoo", publicName: "Test", city: "Olomouc",
      translatedPayloadJson: '{"email":"private@example.invalid"}',
      normalizedWorkspacePayloadJson: '{"phone":"secret"}',
      zohoLeadId: "1064249000000700001", translationValidationStatus: "ok",
    });
    expect(row).toMatchObject({
      requestId, zohoLeadId: "1064249000000700001",
      translatedPayloadJson: "", normalizedWorkspacePayloadJson: "",
    });
    expect(JSON.stringify(row)).not.toContain("private@example.invalid");
  });

  it("accepts legacy sheet headers without payload fields and leaves Zoho ID empty", () => {
    const headers = ["request_id","submitted_at","status","source_language","profession","public_name","city","translation_validation_status"];
    const row = [requestId,"2026-12-28","new","cs","tattoo","Test","Olomouc","ok"];
    expect(parseBeautyMasterRequestSheetValues([headers,row])[0]).toMatchObject({
      requestId, zohoLeadId: "", translatedPayloadJson: "", normalizedWorkspacePayloadJson: "",
    });
  });

  it("rejects malformed Zoho IDs and rejected requests", () => {
    expect(normalizeBeautyMasterRequest({requestId,status:"new",zohoLeadId:"PII"} )?.zohoLeadId).toBe("");
    expect(normalizeBeautyMasterRequest({requestId,status:"rejected"})).toBeNull();
  });
});
