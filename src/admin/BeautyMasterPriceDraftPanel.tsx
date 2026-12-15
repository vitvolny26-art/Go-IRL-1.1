import { useMemo, useState } from "react";
import { maxPriceDraftBytes, parseBeautyMasterPriceDraft, parseBeautyMasterPriceFields, type DraftPriceInputFormat, type DraftPriceRow } from "./beautyMasterPriceDraft";

import type { Master001ReviewDraft } from "./master001TestDraftContract";
import { buildReviewedDraft, requireReviewedRows, type ProfileFields, type ReviewedDraft, type ReviewChoice } from "./beautyMasterReviewedDraft";

const emptyProfile = (): ProfileFields => ({publicName:"",profession:"",description:"",publicLocation:"",exactAddress:"",hours:"",contact:""});
const profileFields: Array<[keyof ProfileFields, string, number]> = [["publicName","Публичное имя",150],["profession","Профессия",100],["description","Описание",4000],["publicLocation","Публичное местоположение",300],["exactAddress","Точный адрес (закрытые данные)",300],["hours","График работы",1000],["contact","Контакт (закрытые данные)",500]];

const issueLabels: Record<string, string> = {
  review_row_format: "Проверьте формат строки", review_csv_format: "CSV содержит повреждённые или многострочные поля; исправьте источник",
  review_price: "Проверьте цену и валюту", review_duration: "Проверьте длительность", duration_missing: "Длительность не указана",
};
const priceText = (row: DraftPriceRow) => row.price ? `${row.price.kind === "from" ? "от " : ""}${row.price.amount}${row.price.kind === "range" ? `–${row.price.maximum}` : ""} ${row.price.currency}` : "";

/** Review only: no RPC, claim, uploads to storage or public publication. */
export function BeautyMasterPriceDraftPanel({initialTestDraft,initialTelegramDraft}: {
  initialTestDraft?:Master001ReviewDraft;
  initialTelegramDraft?:Master001ReviewDraft;
}) {
  const initialDraft = initialTelegramDraft ?? initialTestDraft;
  const [source, setSource] = useState(() => initialDraft?.priceText ?? "");
  const [sourceName, setSourceName] = useState(() => initialTelegramDraft ? "Закрытый черновик из Telegram" : initialTestDraft ? "Закрытый черновик MASTER001 (TEST)" : "Вставленный текст");
  const [format, setFormat] = useState<DraftPriceInputFormat>("text");
  const [fileError, setFileError] = useState("");
  const [loading, setLoading] = useState(false);
  const [corrections, setCorrections] = useState<Record<number, string[]>>({});
  const [excluded, setExcluded] = useState<number[]>([]);
  const [included, setIncluded] = useState<number[]>([]);
  const [profile, setProfile] = useState<ProfileFields>(() => ({...emptyProfile(), exactAddress: initialDraft?.exactAddress ?? ""}));
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const [sourceId, setSourceId] = useState(() => crypto.randomUUID());
  const [snapshot, setSnapshot] = useState<ReviewedDraft | null>(null);
  const [reviewError, setReviewError] = useState("");
  const invalidate = () => { setSnapshot(null); setReviewError(""); };
  const resetReview = () => { setCorrections({}); setExcluded([]); setIncluded([]); setSourceId(crypto.randomUUID()); invalidate(); };
  const resetProfile = () => { setDraftId(crypto.randomUUID()); setProfile(emptyProfile()); setSource(""); setSourceName("Вставленный текст"); setFileError(""); resetReview(); };
  const parsed = useMemo(() => {
    try { return { rows: parseBeautyMasterPriceDraft(source, format), error: "" }; }
    catch { return { rows: [], error: "Допустим текст UTF-8 до 256 КБ и до 500 непустых строк." }; }
  }, [source, format]);
  return <section className="admin-login-card admin-role-invitations admin-master-onboarding">
    <h2>Черновой импорт материалов мастера</h2>
    {initialDraft && <p>Проверьте адрес и каждую строку. Ничего не публикуется.</p>}
    <button type="button" disabled={loading} onClick={resetProfile}>Новый мастер — очистить текущий черновик</button>
    {profileFields.map(([key,label,maxLength]) => <label key={key}>{label}<input value={profile[key]} maxLength={maxLength} disabled={loading} onChange={event => { setProfile(prev=>({...prev,[key]:event.target.value})); invalidate(); }} /></label>)}
    <p>Локальная проверка, независимая от заявки мастера. Не создаёт кабинет, услугу или публичную страницу. При смене источника исправления сбрасываются. CSV: три столбца без заголовка; многострочные поля пока не поддерживаются.</p>
    <label>Формат<select value={format} disabled={loading} onChange={(event) => { setFormat(event.target.value as DraftPriceInputFormat); resetReview(); }}><option value="text">TXT / текст: услуга | цена | длительность</option><option value="csv-comma">CSV: запятая</option><option value="csv-semicolon">CSV: точка с запятой</option></select></label>
    <label>Загрузить прайс<input type="file" accept=".txt,.csv,text/plain,text/csv" disabled={loading} onChange={async (event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file) return;
      setFileError("");
      if (file.size > maxPriceDraftBytes || !(format === "text" ? /\.txt$/iu : /\.csv$/iu).test(file.name)) { setFileError("Выберите TXT или CSV согласно формату, до 256 КБ."); return; }
      setLoading(true);
      try {
        const text = new TextDecoder("utf-8", {fatal:true}).decode(await file.arrayBuffer());
        parseBeautyMasterPriceDraft(text, format);
        setSource(text); setSourceName(file.name); resetReview();
      } catch { setFileError("Файл не является допустимым текстом UTF-8 или превышает лимит строк."); }
      finally { setLoading(false); }
    }} /></label>
    {fileError && <p role="alert">{fileError}</p>}
    <label>Исходный прайс<textarea rows={8} value={source} maxLength={maxPriceDraftBytes} disabled={loading} onChange={(event) => { setSource(event.target.value); setSourceName("Вставленный текст"); resetReview(); }} placeholder="Услуга | от 500 Kč | 45 мин" /></label>
    {parsed.error && <p role="alert">{parsed.error}</p>}
    {parsed.rows.map((original) => {
      const fields = corrections[original.line] ?? [original.name ?? "", priceText(original), original.durationMinutes === null ? "" : `${original.durationMinutes} мин`];
      const row = corrections[original.line] ? parseBeautyMasterPriceFields(fields, original.source, original.line) : original;
      const update = (index:number, value:string) => { setCorrections(prev => ({...prev,[original.line]:fields.map((field,i) => i === index ? value : field)})); setIncluded(prev=>prev.filter(line=>line!==original.line)); invalidate(); };
      return <div key={original.line} className="admin-role-invitation-result">
        <small>{sourceName} · строка {original.line}: {original.source}</small>
        <label><input type="checkbox" checked={excluded.includes(original.line)} disabled={loading} onChange={event => { setExcluded(prev => event.target.checked ? [...prev, original.line] : prev.filter(line => line !== original.line)); setIncluded(prev=>prev.filter(line=>line!==original.line)); invalidate(); }} />Исключить из черновика</label>
        {!excluded.includes(original.line) && <>
          <label>Услуга<input value={fields[0]} disabled={loading} onChange={event => update(0,event.target.value)} /></label>
          <label>Цена с валютой<input value={fields[1]} disabled={loading} onChange={event => update(1,event.target.value)} /></label>
          <label>Длительность<input value={fields[2]} disabled={loading} onChange={event => update(2,event.target.value)} /></label>
          <span>{priceText(row) || "Цена не определена"} · {row.durationMinutes === null ? "Длительность не определена" : `${row.durationMinutes} мин`}</span>
          {row.issues.length > 0 && <p>{row.issues.map(issue => issueLabels[issue]).join(" · ")}</p>}
          <label><input type="checkbox" checked={included.includes(original.line)} disabled={loading || !row.name || original.issues.includes("review_csv_format")} onChange={event=>{setIncluded(prev=>event.target.checked?[...prev,original.line]:prev.filter(line=>line!==original.line));invalidate();}} />Включить строку в закрытый черновик</label>
        </>}
      </div>;
    })}
    <button type="button" disabled={loading || !!parsed.error} onClick={()=>{
      invalidate();
      try {
        const decisions = parsed.rows.flatMap<ReviewChoice>(row=>{
          if (excluded.includes(row.line)) return [{line:row.line,decision:"exclude" as const}];
          if (!included.includes(row.line)) return [];
          const correction=corrections[row.line];
          const fields=correction ? [correction[0],correction[1],correction[2]] as [string,string,string] : undefined;
          return [{line:row.line,decision:"include" as const,fields}];
        });
        setSnapshot(requireReviewedRows(buildReviewedDraft({draftId,sourceId,sourceName,format,source,profile,decisions})));
      } catch { setReviewError("Укажите имя и профессию, исправьте источник и явно включите или исключите каждую строку."); }
    }}>Сформировать закрытый черновик</button>
    {reviewError && <p role="alert">{reviewError}</p>}
    {snapshot && <div role="status">Локальный черновик: {snapshot.services.length} услуг, {snapshot.services.filter(row=>row.reviewRequired).length} требуют уточнения, {snapshot.excludedLines.length} исключено. Не сохранён на сервере и не опубликован.</div>}
  </section>;
}
