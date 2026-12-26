import { describe, expect, it } from "vitest";
import { beautyPageBlockIds, moveBeautyPageBlock, normalizeBeautyPageDesign } from "./beautyPageDesign";

describe("beauty page design", () => {
  it("normalizes legacy and hostile values to the curated contract", () => {
    expect(normalizeBeautyPageDesign({ template: "<script>", palette: "custom", blocks: ["services", "services", "bad"], hiddenBlocks: ["portfolio", "bad"] })).toEqual({
      template: "editorial",
      palette: "rose",
      blocks: ["services", "about", "portfolio", "location", "hours", "contacts"],
      hiddenBlocks: ["portfolio"],
    });
  });

  it("keeps every supported block and moves only within bounds", () => {
    const design = normalizeBeautyPageDesign({ blocks: beautyPageBlockIds });
    expect(moveBeautyPageBlock(design, "services", -1).blocks.slice(0, 2)).toEqual(["services", "about"]);
    expect(moveBeautyPageBlock(design, "about", -1)).toBe(design);
  });
});
