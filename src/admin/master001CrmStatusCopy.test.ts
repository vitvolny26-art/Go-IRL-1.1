import { expect, it } from "vitest";
import source from "./Master001CabinetHandoffPanel.tsx?raw";

it("uses neutral Zoho verification wording for same-owner confirmation and owner transfer", () => {
  expect(source).toContain("verified:'Статус синхронизации подтверждён Zoho'");
  expect(source).not.toContain("verified:'Кабинет передан");
});
