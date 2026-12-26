import { ArrowDown, ArrowUp, Eye, EyeOff, LayoutTemplate } from "lucide-react";
import type { Language } from "../types";
import { buildBeautyPublicProfile, type BeautyWorkspace } from "./beautySetupModel";
import { beautyPagePaletteIds, beautyPageTemplateIds, moveBeautyPageBlock, type BeautyPageBlockId } from "./beautyPageDesign";
import "./beauty-page-design-editor.css";

const blockLabels: Record<BeautyPageBlockId, string> = { about: "О мастере", services: "Услуги", portfolio: "Галерея", location: "Местоположение", hours: "Часы", contacts: "Связь" };
const templateLabels = { editorial: "Editorial", spotlight: "Spotlight", compact: "Compact" } as const;
const paletteLabels = { rose: "Rose", navy: "Navy", sage: "Sage", sand: "Sand" } as const;

export function BeautyPageDesignEditor({ workspace, language, onChange }: { workspace: BeautyWorkspace; language: Language; onChange: (next: BeautyWorkspace) => void }) {
  const design = workspace.pageDesign;
  const update = (pageDesign: BeautyWorkspace["pageDesign"]) => onChange({ ...workspace, pageDesign });
  const visible = (block: BeautyPageBlockId) => !design.hiddenBlocks.includes(block);
  const toggle = (block: BeautyPageBlockId) => update({ ...design, hiddenBlocks: visible(block) ? [...design.hiddenBlocks, block] : design.hiddenBlocks.filter((item) => item !== block) });
  return <section className="beauty-page-design-editor">
    <header><div><LayoutTemplate /><h3>Шаблон и предпросмотр</h3></div><p>Тот же безопасный renderer используется для предпросмотра и публичной страницы. Пустые блоки скрываются автоматически.</p></header>
    <div className="beauty-page-design-controls">
      <fieldset><legend>Шаблон</legend>{beautyPageTemplateIds.map((id) => <button type="button" key={id} aria-pressed={design.template === id} onClick={() => update({ ...design, template: id })}>{templateLabels[id]}</button>)}</fieldset>
      <fieldset><legend>Палитра</legend>{beautyPagePaletteIds.map((id) => <button className={`palette-${id}`} type="button" key={id} aria-pressed={design.palette === id} onClick={() => update({ ...design, palette: id })}>{paletteLabels[id]}</button>)}</fieldset>
      <div className="beauty-page-block-list" aria-label="Порядок блоков">{design.blocks.map((block, index) => <div key={block}><span>{blockLabels[block]}</span><button type="button" aria-label={`${blockLabels[block]} вверх`} disabled={index === 0} onClick={() => update(moveBeautyPageBlock(design, block, -1))}><ArrowUp /></button><button type="button" aria-label={`${blockLabels[block]} вниз`} disabled={index === design.blocks.length - 1} onClick={() => update(moveBeautyPageBlock(design, block, 1))}><ArrowDown /></button><button type="button" aria-label={`${visible(block) ? "Скрыть" : "Показать"} ${blockLabels[block]}`} aria-pressed={visible(block)} onClick={() => toggle(block)}>{visible(block) ? <Eye /> : <EyeOff />}</button></div>)}</div>
    </div>
    <BeautyPageRenderer workspace={workspace} language={language} preview />
  </section>;
}

export function BeautyPageRenderer({ workspace, language, preview = false }: { workspace: BeautyWorkspace; language: Language; preview?: boolean }) {
  const profile = buildBeautyPublicProfile(workspace, language);
  const design = workspace.pageDesign;
  const available: Record<BeautyPageBlockId, boolean> = { about: Boolean(profile.description || profile.experience || profile.specialization), services: profile.services.length > 0, portfolio: profile.portfolio.length > 0, location: Boolean(profile.publicLocation), hours: profile.weekdays.length > 0 && Boolean(profile.startTime && profile.endTime), contacts: Boolean(profile.instagramUrl) };
  const blocks = design.blocks.filter((block) => !design.hiddenBlocks.includes(block) && available[block]);
  return <article className={`beauty-page-renderer template-${design.template} palette-${design.palette}`} data-preview={preview || undefined}><header><small>{preview ? "Мобильный предпросмотр" : "GO IRL Beauty"}</small><h2>{profile.displayName}</h2><p>{profile.serviceName}</p></header>{blocks.map((block) => {
    if (block === "about") return <section key={block}><h3>{blockLabels[block]}</h3><p>{profile.description || profile.specialization || profile.experience}</p></section>;
    if (block === "services") return <section key={block}><h3>{blockLabels[block]}</h3>{profile.services.map((service) => <div className="beauty-page-service" key={service.id}><span><b>{service.name}</b><small>{service.durationMinutes} min</small></span><strong>{service.priceCzk} Kč</strong></div>)}</section>;
    if (block === "portfolio") return <section key={block}><h3>{blockLabels[block]}</h3><div className="beauty-page-gallery">{profile.portfolio.map((item) => <img key={item.id} src={item.imageUrl} alt={item.alt} />)}</div></section>;
    if (block === "location") return <section key={block}><h3>{blockLabels[block]}</h3><p>{profile.publicLocation}</p></section>;
    if (block === "hours") return <section key={block}><h3>{blockLabels[block]}</h3><p>{profile.startTime}–{profile.endTime}</p></section>;
    return <section key={block}><h3>{blockLabels[block]}</h3><a href={profile.instagramUrl} target="_blank" rel="noreferrer">Instagram</a></section>;
  })}</article>;
}
