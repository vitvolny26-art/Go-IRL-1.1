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
if(globalThis.process.argv.includes('--fixture')){
 const fixture=JSON.stringify([{title:'Festival fixture',startDate:'2026-12-20'},{title:'Ordinary event',startDate:'2026-12-20'}]);
 if(parseFestivals(fixture).length!==1)throw Error('festival fixture failed');
 stdout.write('Festival positive fixture PASS\n');
}else for(const url of urls){
 try{
 const r=await globalThis.fetch(url,{redirect:"error",signal:globalThis.AbortSignal.timeout(15000)});
 const reader=r.body.getReader(),chunks=[];let size=0;
 while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>2097152){await reader.cancel();throw Error("size_limit");}chunks.push(Buffer.from(x.value));}
 const body=Buffer.concat(chunks).toString("utf8");
 const matches=parseFestivals(body);
 const plain=body.replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ");
 // Source evidence only, not a normalized event or publication decision.
 const evidence=Array.from(plain.matchAll(/\d{1,2}\.\s*\d{1,2}\.\s*20\d{2}[^<>]{0,160}(?:festival|Olomoucké Vánoce)/gi),m=>m[0]).slice(0,20);
 if(url.includes("vanocnitrhy.eu")){const m=plain.match(/22 NOVEMBER\s*[—–-]\s*24 DECEMBER 2026/i);if(m)evidence.push(m[0]);}
 stdout.write(JSON.stringify({url,evidence,publication_authorized:false})+"\n");
 stdout.write(JSON.stringify({url,status:r.status,bytes:size,candidates:matches,publication_authorized:false})+"\n");
 }catch(e){stdout.write(JSON.stringify({url,error:e.name,publication_authorized:false})+"\n");}
}
