import {stdout} from "node:process";
import {Buffer} from "node:buffer";
// Public festival discovery only. No publication or external writes.
const urls=["https://www.olomouc.eu/api/v1/events","https://www.olomouc.eu/aktualni-informace/akce","https://tourism.olomouc.eu/","https://www.vanocnitrhy.eu/?lang=en"];
export function parseFestivals(body){
 const matches=[];function visit(v,depth=0){if(!v||typeof v!=="object"||depth>20||matches.length>=100)return;if(Array.isArray(v)){for(const x of v)visit(x,depth+1);return;}const title=v.name||v.title;const date=v.startDate||v.start_date||v.date;if(typeof title==="string"&&typeof date==="string"&&/festival|slavnosti|festiv/i.test(title))matches.push({title:title.slice(0,200),date});for(const x of Object.values(v))visit(x,depth+1);}
 try{visit(JSON.parse(body));}catch{/* HTML JSON-LD only */}
 for(const m of body.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{visit(JSON.parse(m[1]));}catch{/* malformed source */}}

 return matches;
}
function normalize(rows,today){
 const until=new Date(Date.parse(today+"T00:00:00Z")+16*86400000).toISOString().slice(0,10);
 const map=new Map();
 for(const r of rows){
 if(r.start>until||r.end<today||r.end<r.start)continue;
 const key=r.title.normalize("NFKC").toLowerCase()+"|"+r.start;
 const old=map.get(key);
 if(old){old.sources=[...new Set([...old.sources,...r.sources])];if(old.end!==r.end){old.date_conflict=true;old.end_alternatives=[...new Set([old.end,...(old.end_alternatives||[]),r.end])];}}
 else map.set(key,{...r,city:"olomouc",vertical:"festivals",status:"needs_editorial_review",publication_authorized:false});
 }
 return [...map.values()];
}
function extractCalendar(plain,url){
 const rows=[];
 const iso=(d,m,y)=>{const s=y+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0");return Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s?s:null;};
 if(url==="https://tourism.olomouc.eu/"){
 for(const m of plain.matchAll(/(\d{1,2})\.\s*(\d{1,2})\.\s*(20\d{2}),\s*\d{1,2}:\d{2}\s*-\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(20\d{2}),\s*\d{1,2}:\d{2}\s+(Olomoucké Vánoce|Olomoucký tvarůžkový festival)/gi)){
 const start=iso(m[1],m[2],m[3]),end=iso(m[4],m[5],m[6]);if(start&&end)rows.push({title:m[7],start,end,sources:[url]});
 }
 }
 if(url.includes("vanocnitrhy.eu"))for(const m of plain.matchAll(/(\d{1,2}) NOVEMBER\s*[—–-]\s*(\d{1,2}) DECEMBER (20\d{2})/gi)){
 const start=iso(m[1],"11",m[3]),end=iso(m[2],"12",m[3]);if(start&&end)rows.push({title:"Olomoucké Vánoce",start,end,sources:[url]});
 }
 return rows;
}
const all=[];
if(globalThis.process.argv.includes('--fixture')){
 const fixture=JSON.stringify([{title:'Festival fixture',startDate:'2026-12-20'},{title:'Ordinary event',startDate:'2026-12-20'}]);
 if(parseFestivals(fixture).length!==1)throw Error('festival fixture failed');
 const a={title:"Olomoucké Vánoce",start:"2026-11-22",end:"2026-12-23",sources:["a"]};
 const rows=normalize([a,{...a,end:"2026-12-24",sources:["b"]},{...a,title:"Outside",start:"2027-04-17",end:"2027-04-18"}],"2026-12-12");
 if(rows.length!==1||!rows[0].date_conflict||rows[0].sources.length!==2)throw Error("normalization fixture failed");
 stdout.write('Festival positive fixture PASS\n');
}else for(const url of urls){
 try{
 const r=await globalThis.fetch(url,{redirect:"error",signal:globalThis.AbortSignal.timeout(15000)});
 const reader=r.body.getReader(),chunks=[];let size=0;
 while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>2097152){await reader.cancel();throw Error("size_limit");}chunks.push(Buffer.from(x.value));}
 const body=Buffer.concat(chunks).toString("utf8");
 const matches=parseFestivals(body);
 const plain=body.replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ");
 all.push(...extractCalendar(plain,url));
 // Source evidence only, not a normalized event or publication decision.
 const evidence=Array.from(plain.matchAll(/\d{1,2}\.\s*\d{1,2}\.\s*20\d{2}[^<>]{0,160}(?:festival|Olomoucké Vánoce)/gi),m=>m[0]).slice(0,20);
 if(url.includes("vanocnitrhy.eu")){const m=plain.match(/22 NOVEMBER\s*[—–-]\s*24 DECEMBER 2026/i);if(m)evidence.push(m[0]);}
 stdout.write(JSON.stringify({url,evidence,publication_authorized:false})+"\n");
 stdout.write(JSON.stringify({url,status:r.status,bytes:size,candidates:matches,publication_authorized:false})+"\n");
 }catch(e){stdout.write(JSON.stringify({url,error:e.name,publication_authorized:false})+"\n");}
}

if(!globalThis.process.argv.includes("--fixture")){const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Prague",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());stdout.write(JSON.stringify({today,normalized:normalize(all,today),publication_authorized:false})+"\n");}
