// Isolated public source probe. No credentials, writes, or publication.
const sources = [
"https://www.galeriesantovka.cz/events/stores-events/",
"https://www.mojecity.cz/akce/a-159/?filter=obchod",
"https://ochana.cz/",
"https://www.olympiaolomouc.cz/akce/",
"https://www.aqua-olomouc.cz/programy/programy-na-vsedni-den",
"https://kraj-olc.rodinnepasy.cz/uvod/novinky",
"https://www.olomouc.eu/api/v1/events"
];
for (const url of sources) {
 try {
 const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok||!r.body) {console.log(JSON.stringify({url,status:r.status}));continue;}
 const reader=r.body.getReader();let size=0;const chunks=[];
 try {while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2097152){await reader.cancel();throw Error("body_limit");}chunks.push(value);}}finally{reader.releaseLock();}
 const body=Buffer.concat(chunks).toString("utf8");
 const candidates=[];
 function walk(x,depth=0){if(depth>20||!x||typeof x!=="object"||candidates.length>=100)return;if([x["@type"]].flat().includes("Event")&&typeof x.name==="string"&&typeof x.startDate==="string")candidates.push({title:x.name.slice(0,200),starts_at:x.startDate,source:url,publication_authorized:false});for(const v of Object.values(x))walk(v,depth+1);}
 if(r.headers.get("content-type")?.includes("json"))walk(JSON.parse(body));
 else for(const m of body.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{walk(JSON.parse(m[1]));}catch{}}
 console.log(JSON.stringify({url,status:r.status,bytes:size,candidates}));
 }catch(e){console.log(JSON.stringify({url,error:e.name}));}
}
