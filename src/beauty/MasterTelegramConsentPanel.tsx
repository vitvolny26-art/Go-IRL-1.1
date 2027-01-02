import {useEffect,useRef,useState} from 'react';
import type {Language} from '../types';
import type {BeautyWorkspaceScope} from './beautyWorkspaceAccountScope';
import {assertBeautyWorkspaceScope} from './beautyWorkspaceAccountSession';
import {beautyWorkspaceSupabase} from './beautyWorkspaceSupabase';
const copy:Record<Language,string[]>={
 ru:['Городская группа Telegram','Я разрешаю разместить именно показанную визитку и подпись в городской группе Telegram и подтверждаю права на изображение. Могу отозвать согласие.','Подтвердить Telegram','Отозвать','Согласие сохранено.','Не удалось подтвердить материалы.'],
 uk:['Міська група Telegram','Дозволяю опублікувати саме показане зображення й підпис у міській групі Telegram та підтверджую права на зображення. Можу відкликати згоду.','Підтвердити Telegram','Відкликати','Згоду збережено.','Не вдалося перевірити матеріали.'],
 cs:['Městská skupina Telegram','Souhlasím se zveřejněním přesně zobrazené vizitky a textu v městské skupině Telegram. Potvrzuji práva k obrázku; souhlas mohu odvolat.','Potvrdit Telegram','Odvolat','Souhlas uložen.','Podklady nelze ověřit.'],
 en:['City Telegram group','I approve the exact displayed image and caption in the city Telegram group and confirm image rights. I can withdraw this consent.','Approve Telegram','Withdraw','Consent saved.','Unable to verify materials.'],
 pl:['Miejska grupa Telegram','Zgadzam się na publikację dokładnie pokazanego obrazu i tekstu w miejskiej grupie Telegram oraz potwierdzam prawa do obrazu. Mogę wycofać zgodę.','Potwierdź Telegram','Cofnij','Zgoda zapisana.','Nie można zweryfikować materiałów.'],
 sk:['Mestská skupina Telegram','Súhlasím so zverejnením presne zobrazenej vizitky a textu v mestskej skupine Telegram. Potvrdzujem práva k obrázku; súhlas môžem odvolať.','Potvrdiť Telegram','Odvolať','Súhlas uložený.','Podklady sa nepodarilo overiť.']
};
type Row={id:string;fingerprint:string;caption:string;card_sha256:string;asset_path:string|null;is_current:boolean;owner_approved_at:string|null;revoked_at:string|null;state:string};
const bytesHash=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
export function MasterTelegramConsentPanel({scope,slug,language,disabled}:{scope:BeautyWorkspaceScope;slug:string;language:Language;disabled:boolean}){
 const t=copy[language],[row,setRow]=useState<Row|null>(null),[img,setImg]=useState(''),[check,setCheck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const epoch=useRef(0),working=useRef(false);
 useEffect(()=>{const n=++epoch.current;let objectUrl='';setRow(null);setImg('');setCheck(false);setError(false);
 if(scope.key.startsWith('trusted:')&&slug)void(async()=>{try{assertBeautyWorkspaceScope(scope);const db=beautyWorkspaceSupabase(scope),r=await db.rpc('go_irl_my_master_tg',{p_slug:slug});assertBeautyWorkspaceScope(scope);if(epoch.current!==n)return;
 if(r.error)throw Error('load');const q=r.data as Row|null;setRow(q);if(!q||!q.is_current||q.revoked_at||!q.asset_path)return;
 const a=await db.storage.from('beauty-share-cards').download(q.asset_path);assertBeautyWorkspaceScope(scope);if(epoch.current!==n)return;
 if(a.error||!a.data||a.data.size>8_000_000||await bytesHash(await a.data.arrayBuffer())!==q.card_sha256)throw Error('hash');
 if(epoch.current!==n)return;objectUrl=URL.createObjectURL(a.data);setImg(objectUrl);
 }catch{if(epoch.current===n)setError(true)}})();return()=>{epoch.current++;if(objectUrl)URL.revokeObjectURL(objectUrl)};},[scope,slug]);
 async function decide(d:'accept'|'revoke'){if(!row||busy||working.current||(d==='accept'&&(!check||!img||disabled||error||!row.is_current||row.revoked_at||row.owner_approved_at)))return;
 const n=epoch.current;working.current=true;setBusy(true);try{assertBeautyWorkspaceScope(scope);const db=beautyWorkspaceSupabase(scope),r=await db.rpc('go_irl_decide_master_tg',{p_id:row.id,p_fingerprint:row.fingerprint,p_decision:d});assertBeautyWorkspaceScope(scope);if(r.error||r.data!==true)throw Error('decision');const actual=await db.rpc('go_irl_my_master_tg',{p_slug:slug});assertBeautyWorkspaceScope(scope);if(actual.error||actual.data?.id!==row.id||(d==='accept'&&!actual.data?.owner_approved_at)||(d==='revoke'&&!actual.data?.revoked_at))throw Error('readback');if(epoch.current===n){setRow(actual.data);setCheck(false);setError(false)}}catch{if(epoch.current===n)setError(true)}finally{working.current=false;if(epoch.current===n)setBusy(false)}}
 if(!row)return null;
 return <section className="beauty-workspace-subsection" aria-label={t[0]} data-master-telegram-consent><h3>{t[0]}</h3>{error&&<p role="alert">{t[5]}</p>}{img&&<img src={img} alt={t[0]} style={{width:'100%',maxWidth:360,aspectRatio:'4/3',objectFit:'contain'}}/>}<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}} lang="cs">{row.caption}</p>{row.owner_approved_at&&!row.revoked_at?<p role="status">{t[4]}</p>:!row.revoked_at&&row.is_current&&<><label><input type="checkbox" checked={check} disabled={!img||busy||disabled||error} onChange={e=>setCheck(e.target.checked)}/>{t[1]}</label><button type="button" className="beauty-secondary" disabled={!check||!img||busy||disabled||error} onClick={()=>void decide('accept')}>{t[2]}</button></>}{!row.revoked_at&&<button type="button" className="beauty-secondary" disabled={busy} onClick={()=>void decide('revoke')}>{t[3]}</button>}</section>
}
