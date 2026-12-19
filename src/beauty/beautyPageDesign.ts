export const beautyPageTemplateIds = ["editorial", "spotlight", "compact"] as const;
export type BeautyPageTemplateId = (typeof beautyPageTemplateIds)[number];

export const beautyPagePaletteIds = ["rose", "navy", "sage", "sand"] as const;
export type BeautyPagePaletteId = (typeof beautyPagePaletteIds)[number];

export const beautyPageBlockIds = ["about", "services", "portfolio", "location", "hours", "contacts"] as const;
export type BeautyPageBlockId = (typeof beautyPageBlockIds)[number];

export type BeautyPageDesign = {
  template: BeautyPageTemplateId;
  palette: BeautyPagePaletteId;
  blocks: BeautyPageBlockId[];
  hiddenBlocks: BeautyPageBlockId[];
};

export const createDefaultBeautyPageDesign = (): BeautyPageDesign => ({
  template: "editorial",
  palette: "rose",
  blocks: [...beautyPageBlockIds],
  hiddenBlocks: [],
});

const isTemplate = (value: unknown): value is BeautyPageTemplateId =>
  typeof value === "string" && beautyPageTemplateIds.includes(value as BeautyPageTemplateId);
const isPalette = (value: unknown): value is BeautyPagePaletteId =>
  typeof value === "string" && beautyPagePaletteIds.includes(value as BeautyPagePaletteId);
const isBlock = (value: unknown): value is BeautyPageBlockId =>
  typeof value === "string" && beautyPageBlockIds.includes(value as BeautyPageBlockId);

export const normalizeBeautyPageDesign = (value: unknown): BeautyPageDesign => {
  const defaults = createDefaultBeautyPageDesign();
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaults;
  const candidate = value as Partial<BeautyPageDesign>;
  const requested = Array.isArray(candidate.blocks) ? candidate.blocks.filter(isBlock) : [];
  const blocks = [...new Set(requested), ...beautyPageBlockIds.filter((block) => !requested.includes(block))];
  const hiddenBlocks = Array.isArray(candidate.hiddenBlocks)
    ? [...new Set(candidate.hiddenBlocks.filter(isBlock))]
    : [];
  return {
    template: isTemplate(candidate.template) ? candidate.template : defaults.template,
    palette: isPalette(candidate.palette) ? candidate.palette : defaults.palette,
    blocks,
    hiddenBlocks,
  };
};

export const moveBeautyPageBlock = (design: BeautyPageDesign, block: BeautyPageBlockId, direction: -1 | 1) => {
  const index = design.blocks.indexOf(block);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= design.blocks.length) return design;
  const blocks = [...design.blocks];
  [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
  return { ...design, blocks };
};
