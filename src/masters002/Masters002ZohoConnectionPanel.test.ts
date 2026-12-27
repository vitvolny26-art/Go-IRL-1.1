import { describe, expect, it } from "vitest";
import source from "./Masters002ZohoConnectionPanel.tsx?raw";

describe("MASTERS002B Zoho connection UI", () => {
  it("has personal connection and disconnect controls", () => {
    expect(source).toContain("Подключить личный Zoho одной кнопкой");
    expect(source).toContain("Отключить Zoho");
    expect(source).toContain("readMasters002ZohoConnection");
  });
});
