import { inspectPdfMaterial, preparePdfPage } from "./beautyMasterPdfDraft";
import { useMemo, useState } from "react";
import { maxPriceDraftBytes, parseBeautyMasterPriceDraft, parseBeautyMasterPriceFields, priceDraftFileExtension, type DraftPriceInputFormat, type DraftPriceRow } from "./beautyMasterPriceDraft";

import { readLocalPhoto, reviewPhotoMaterials, maxPhotoCount, type LocalPhoto } from "./beautyMasterPhotoDraft";
import { nativePhotoDetector, recognizePhoto } from "./beautyMasterPhotoOcr";
import { BeautyMasterPhotoPreview } from "./BeautyMasterPhotoPreview";
import { readBeautyMasterXlsx, validateBeautyXlsxFile } from "./beautyMasterXlsxDraft";
import type { Master001ReviewDraft } from "./master001TestDraftContract";
import { buildReviewedDraft, requireReviewedRows, type ProfileFields, type ReviewedDraft, type ReviewChoice, type ReviewInput } from "./beautyMasterReviewedDraft";

import { exportPortableReviewFile, privateDraftFileMaxBytes, restorePortableReviewFile } from "./beautyMasterPortableDraft";

const emptyProfile = (): ProfileFields => ({publicName:"",profession:"",description:"",publicLocation:"",exactAddress:"",hours:"",contact:""});
const profileFields: Array<[keyof ProfileFields, string, number]> = [["publicName","Публичное имя",150],["profession","Профессия",100],["description","Описание",4000],["publicLocation","Публичное местоположение",300],["exactAddress","Точный адрес (закрытые данные)",300],["hours","График работы",1000],["contact","Контакт (закрытые данные)",500]];

const issueLabels: Record<string, string> = {
  review_row_format: "Проверьте формат строки", review_csv_format: "Таблица содержит повреждённые или многострочные поля; исправьте источник",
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
  const [xlsxHeader, setXlsxHeader] = useState(false);
  const [loading, setLoading] = useState(false);
  const [corrections, setCorrections] = useState<Record<number, string[]>>({});
  const [excluded, setExcluded] = useState<number[]>([]);
  const [included, setIncluded] = useState<number[]>([]);
  const [profile, setProfile] = useState<ProfileFields>(() => ({...emptyProfile(), exactAddress: initialDraft?.exactAddress ?? ""}));
  const [draftId, setDraftId] = useState<string>(() => crypto.randomUUID());
  const [sourceId, setSourceId] = useState<string>(() => crypto.randomUUID());
  const [photos,setPhotos] = useState<LocalPhoto[]>([]);
  const [photoSourceId,setPhotoSourceId] = useState<string|null>(null);
  const [pdfName,setPdfName] = useState("");
  const [pdfPage,setPdfPage] = useState("1");
  const [pdfText,setPdfText] = useState("");
  const [pdfSource,setPdfSource] = useState(false);
  const [ocrRaw,setOcrRaw] = useState("");
  const [photoError,setPhotoError] = useState("");
  const [snapshot, setSnapshot] = useState<(ReviewedDraft & ReturnType<typeof reviewPhotoMaterials>) | null>(null);
  const [reviewError, setReviewError] = useState("");
  const invalidate = () => { setSnapshot(null); setReviewError(""); };
  const resetReview = () => { setCorrections({}); setExcluded([]); setIncluded([]); setSourceId(crypto.randomUUID()); invalidate(); };
  const resetProfile = () => { setDraftId(crypto.randomUUID()); setProfile(emptyProfile()); setSource(""); setSourceName("Вставленный текст"); setFormat("text"); setFileError(""); setXlsxHeader(false); setPhotos([]); setPhotoSourceId(null); setPhotoError(""); setOcrRaw(""); setPdfName(""); setPdfPage("1"); setPdfText(""); setPdfSource(false); resetReview(); };
  const choosePhotoSource = (photo:LocalPhoto) => {
    setPdfSource(false); setOcrRaw(""); setPhotoSourceId(photo.id); setSourceName(`Фото: ${photo.name}`); setFormat("text"); setSource(""); setFileError(""); resetReview();
  };
  const removePhoto = (id:string) => {
    setPhotos(prev=>prev.filter(photo=>photo.id!==id));
    if (photoSourceId===id) { setOcrRaw(""); setPhotoSourceId(null); setSource(""); setSourceName("Вставленный текст"); resetReview(); }
    else invalidate();
  };
  const parsed = useMemo(() => {
    try { return { rows: parseBeautyMasterPriceDraft(source, format), error: "" }; }
    catch (error) { return { rows: [], error: error instanceof Error && error.message === "invalid_price_header" ? "Заголовок: Услуга, Цена, Длительность (необязательно). Проверьте порядок столбцов и наличие строк услуг." : "Допустим текст UTF-8 до 256 КБ и до 500 строк услуг." }; }
  }, [source, format]);
  const currentReviewInput = (): ReviewInput => ({draftId,sourceId,sourceName,format,source,profile,decisions:parsed.rows.flatMap<ReviewChoice>(row=>{
    if(excluded.includes(row.line))return [{line:row.line,decision:"exclude" as const}];
    if(!included.includes(row.line))return [];
    const correction=corrections[row.line];
    return [{line:row.line,decision:"include" as const,fields:correction ? [correction[0],correction[1],correction[2]] : undefined}];
  })});
  const downloadPrivate = async () => {
    if (!snapshot) return;
    setLoading(true);setReviewError("");
    try {
      const payload=await exportPortableReviewFile(currentReviewInput(),photos,photoSourceId);
      const url=URL.createObjectURL(new Blob([payload],{type:"application/json"}));
      try { const link=document.createElement("a");link.href=url;link.download="go-irl-private-master-review.json";link.click(); }
      finally { window.setTimeout(()=>URL.revokeObjectURL(url),1000); }
    }catch{setReviewError("Не удалось сохранить приватный черновик.");}finally{setLoading(false);}
  };
  const openPrivate = async (file:File) => {
    if ((source.trim() || Object.values(profile).some(value=>value.trim()) || photos.length) && !window.confirm("Открытие файла заменит текущий локальный черновик. Продолжить?")) return;
    setLoading(true);setReviewError("");
    try {
      const d=await restorePortableReviewFile(file);const r=d.review;
      // Replace all UI fields atomically only after full native parser and photo validation.
      setDraftId(r.draftId);setSourceId(r.sourceId);setSourceName(r.sourceName);setFormat(r.format);setSource(r.source);setProfile(r.profile);
      setIncluded(r.decisions.filter(x=>x.decision==="include").map(x=>x.line));setExcluded(r.decisions.filter(x=>x.decision==="exclude").map(x=>x.line));
      setCorrections(Object.fromEntries(r.decisions.filter(x=>x.fields).map(x=>[x.line,x.fields!])));
      setPhotos(d.photos);setPhotoSourceId(d.photoSourceId);setPdfSource(false);setPdfName("");setPdfText("");setOcrRaw("");setFileError("");setPhotoError("");setSnapshot(d.snapshot);
    }catch{setReviewError("Файл черновика не соответствует формату или повреждён. Текущий черновик не изменён.");}finally{setLoading(false);}
  };
  return <section className="admin-login-card admin-role-invitations admin-master-onboarding">
    <h2>Черновой импорт материалов мастера</h2>
    <p>Приватный файл позволяет продолжить работу позже. Содержит контактные данные и локальные фото; храните его в защищённом месте. Файл не передаётся на сервер.</p>
    <label>Открыть приватный черновик JSON<input type="file" accept="application/json,.json" disabled={loading} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";if(!file)return;if(file.size>privateDraftFileMaxBytes){setReviewError("Лимит приватного файла 36 МиБ.");return;}void openPrivate(file);}} /></label>
    <button type="button" disabled={loading||!snapshot} onClick={()=>void downloadPrivate()}>Сохранить приватный черновик JSON</button>
    {initialDraft && <p>Проверьте адрес и каждую строку. Ничего не публикуется.</p>}
    <button type="button" disabled={loading} onClick={resetProfile}>Новый мастер — очистить текущий черновик</button>
    {profileFields.map(([key,label,maxLength]) => <label key={key}>{label}<input value={profile[key]} maxLength={maxLength} disabled={loading} onChange={event => { setProfile(prev=>({...prev,[key]:event.target.value})); invalidate(); }} /></label>)}
    <h3>Фотографии и скриншоты материалов</h3>
    <p>JPEG, PNG, WebP: до 8 МиБ на файл, до 5 фотографий и 24 МиБ суммарно. Предпросмотр только в памяти этого черновика. Распознавание доступно только при наличии встроенного TextDetector браузера. Иначе перенесите сведения вручную. Результат распознавания не подтверждает ни одной услуги. Выбор для галереи не разрешает публикацию.</p>
    <label>Добавить фотографию<input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" disabled={loading || photos.length>=maxPhotoCount} onChange={async event=>{
      const file=event.currentTarget.files?.[0]; event.currentTarget.value="";
      if (!file) return;
      setPhotoError(""); setLoading(true);
      try {
        const photo=await readLocalPhoto(file,draftId,photos);
        setPhotos(prev=>[...prev,photo]); invalidate();
      } catch (error) {
        setPhotoError(error instanceof Error && error.message==="photo_limit" ? "Превышен лимит фотографий или размера." : "Фото повреждено, слишком большое по разрешению или имеет неподдерживаемый формат.");
      } finally {setLoading(false);}
    }} /></label>
    {photoError && <p role="alert">{photoError}</p>}
    {photos.map(photo=><div key={photo.id} className="admin-role-invitation-result">
      <small>{photo.name} · {photo.width} × {photo.height}</small>
      <BeautyMasterPhotoPreview photo={photo}/>
      <label><input type="checkbox" checked={photo.gallery} disabled={loading} onChange={event=>{const gallery=event.target.checked;setPhotos(prev=>prev.map(p=>p.id===photo.id?{...p,gallery}:p));invalidate();}}/>Отметить для будущей галереи (закрытый черновик)</label>
      <button type="button" disabled={loading || photoSourceId===photo.id} onClick={()=>choosePhotoSource(photo)}>Начать прайс по этому фото — заменить текущий текст</button>
      <button type="button" disabled={loading || !nativePhotoDetector()} onClick={async()=>{
        setLoading(true); setPhotoError("");
        try { const result=await recognizePhoto(photo,draftId); choosePhotoSource(photo); setSource(result.text); setOcrRaw(result.raw); }
        catch { setPhotoError("Распознавание недоступно или не удалось. Текущий прайс сохранён; используйте ручной перенос."); }
        finally {setLoading(false);}
      }}>Распознать текст фото — заменить текущий прайс</button>
      {photoSourceId===photo.id && ocrRaw && <details><summary>Исходный распознанный текст — сверить с фото</summary><pre style={{whiteSpace:"pre-wrap"}}>{ocrRaw}</pre></details>}
      {photoSourceId===photo.id && <p role="status">Источник прайса: это фото. Перепишите строки ниже.</p>}
      <button type="button" disabled={loading} onClick={()=>removePhoto(photo.id)}>Удалить фото{photoSourceId===photo.id?" и связанный прайс":""}</button>
    </div>)}
    <p>Локальная проверка, независимая от заявки мастера. Не создаёт кабинет, услугу или публичную страницу. При смене источника исправления сбрасываются. Вставьте таблицу из Excel или Google Sheets через TSV (табуляция) либо загрузите TXT, CSV, TSV. Столбцы: услуга, цена с валютой, длительность (необязательно). Заголовок пропускается только в явно выбранном режиме с распознанными названиями столбцов. Многострочные поля не поддерживаются.</p>
    <label>Формат<select value={format} disabled={loading || photoSourceId!==null || pdfSource} onChange={(event) => { setFormat(event.target.value as DraftPriceInputFormat); resetReview(); }}><option value="text">TXT / текст: услуга | цена | длительность</option><option value="csv-comma">CSV: запятая</option><option value="csv-semicolon">CSV: точка с запятой</option><option value="tsv">TSV / таблица: табуляция</option><option value="csv-comma-header">CSV: запятая, с заголовком</option><option value="csv-semicolon-header">CSV: точка с запятой, с заголовком</option><option value="tsv-header">TSV / таблица: с заголовком</option></select></label>
    <label>Загрузить прайс<input type="file" accept={priceDraftFileExtension(format)} disabled={loading} onChange={async (event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file) return;
      setFileError("");
      if (file.size > maxPriceDraftBytes || !file.name.toLowerCase().endsWith(priceDraftFileExtension(format))) { setFileError("Выберите TXT, CSV или TSV согласно формату, до 256 КБ."); return; }
      setLoading(true);
      try {
        const text = new TextDecoder("utf-8", {fatal:true}).decode(await file.arrayBuffer());
        parseBeautyMasterPriceDraft(text, format);
        setSource(text); setSourceName(file.name); setPhotoSourceId(null); setPdfSource(false); setOcrRaw(""); resetReview();
      } catch (error) { setFileError(error instanceof Error && error.message === "invalid_price_header" ? "Не распознан заголовок или отсутствуют строки услуг." : "Файл не является допустимым текстом UTF-8 или превышает лимит строк."); }
      finally { setLoading(false); }
    }} /></label>
    <p>Для XLSX: один видимый лист, столбцы A–C (услуга, цена с валютой, необязательная длительность), до 2 МиБ. Формулы, скрытые строки/столбцы, объединённые ячейки и сложные книги не импортируются. Числа без явно записанных валюты или единицы длительности остаются на уточнение.</p>
    <label><input type="checkbox" checked={xlsxHeader} disabled={loading} onChange={event => setXlsxHeader(event.target.checked)} />В XLSX первая непустая строка — заголовок</label>
    <label>Загрузить XLSX<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={loading} onChange={async event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file) return;
      setFileError(""); setLoading(true);
      try {
        validateBeautyXlsxFile(file);
        const imported = await readBeautyMasterXlsx(await file.arrayBuffer(), xlsxHeader);
        const name = `${file.name} · ${imported.sheetName}`;
        // XLSX sheet metadata must not contain control characters.
        // eslint-disable-next-line no-control-regex
        if (name.length > 255 || /[\u0000-\u001f\u007f]/u.test(name)) throw Error("invalid_xlsx_name");
        setFormat(xlsxHeader ? "tsv-header" : "tsv");
        setSource(imported.text); setSourceName(name); setPhotoSourceId(null); setPdfSource(false); setOcrRaw(""); resetReview();
      } catch (error) {
        const code = error instanceof Error ? error.message : "invalid_xlsx";
        setFileError(code === "xlsx_single_visible_sheet_required" ? "Нужен один видимый лист XLSX." : code === "xlsx_formula_or_metadata" ? "XLSX содержит формулы или неподдерживаемые данные. Сохраните значения в отдельной таблице." : code === "invalid_price_header" ? "Не распознан заголовок XLSX или отсутствуют строки услуг." : "XLSX повреждён, превышает лимиты или содержит неподдерживаемую структуру. Используйте простую таблицу либо TSV.");
      } finally { setLoading(false); }
    }} /></label>
    <h3>PDF — ручной перенос текста страницы</h3>
    <p>До 8 МиБ. Проверяется только тип и заголовок файла. PDF не открывается и не отправляется на сервер. Скопируйте текст из доверенного просмотрщика самостоятельно; автоматическое извлечение и OCR PDF недоступны.</p>
    <label>Выбрать PDF<input type="file" accept=".pdf,application/pdf" disabled={loading} onChange={async event=>{
      const file=event.currentTarget.files?.[0]; event.currentTarget.value=""; if(!file)return;
      setLoading(true); setFileError(""); setPdfName(""); setPdfPage("1"); setPdfText("");
      try {setPdfName(await inspectPdfMaterial(file)); setPdfPage("1"); setPdfText("");}
      catch {setFileError("Недопустимый заголовок, тип или размер PDF.");}
      finally {setLoading(false);}
    }}/></label>
    {pdfName && <div><p>{pdfName}</p>
      <label>Номер страницы (укажите вручную)<input value={pdfPage} inputMode="numeric" disabled={loading} onChange={event=>setPdfPage(event.target.value)}/></label>
      <label>Скопированный текст страницы<textarea value={pdfText} maxLength={maxPriceDraftBytes} disabled={loading} onChange={event=>setPdfText(event.target.value)}/></label>
      <button type="button" disabled={loading} onClick={()=>{
        try {const result=preparePdfPage(pdfName,Number(pdfPage),pdfText); parseBeautyMasterPriceDraft(result.text,"text"); setSource(result.text); setSourceName(result.sourceName); setFormat("text"); setPhotoSourceId(null); setOcrRaw(""); setPdfSource(true); setFileError(""); resetReview();}
        catch {setFileError("Проверьте номер страницы, текст и лимиты. Текущий прайс сохранён.");}
      }}>Перенести текст страницы — заменить текущий прайс</button>
    </div>}
    {fileError && <p role="alert">{fileError}</p>}
    <label>Исходный прайс<textarea rows={8} value={source} maxLength={maxPriceDraftBytes} disabled={loading} onChange={(event) => { setSource(event.target.value); if (photoSourceId===null && !pdfSource) setSourceName("Вставленный текст"); resetReview(); }} placeholder="Услуга | от 500 Kč | 45 мин" /></label>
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
        setSnapshot({...requireReviewedRows(buildReviewedDraft(currentReviewInput())),...reviewPhotoMaterials(draftId,photos,photoSourceId)});
      } catch { setReviewError("Укажите имя и профессию, исправьте источник и явно включите или исключите каждую строку."); }
    }}>Сформировать закрытый черновик</button>
    {reviewError && <p role="alert">{reviewError}</p>}
    {snapshot && <div role="status">Локальный черновик: {snapshot.services.length} услуг, {snapshot.services.filter(row=>row.reviewRequired).length} требуют уточнения, {snapshot.excludedLines.length} исключено; {snapshot.media.length} фото, {snapshot.media.filter(photo=>photo.gallery).length} отмечено для будущей галереи. Не сохранён на сервере и не опубликован.</div>}
  </section>;
}
