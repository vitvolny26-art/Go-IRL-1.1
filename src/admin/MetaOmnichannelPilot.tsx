import {useState} from "react";
import {getTrustedAccessToken} from "../authSession";
const choices=[{id:"3bc82571-fad6-43eb-9420-c8ca4e76d903",label:"Kvarky a skvarky"},{id:"7fe44af4-a238-4e95-9abc-883d05cd5dff",label:"Volejbal 27.12 18:00"}];
type Preview={card:{eventId:string;imageUrl:string;storyUrl?:string;caption:string;expiresAt:string;fingerprint:string};records:Array<{placement:string;status:string;provider_id?:string}>;ready:boolean};
async function request(eventId:string,payload?:{mode:"feeds"|"stories";fingerprint:string;confirm:true}){
 const token=await getTrustedAccessToken();if(!token)throw new Error("trusted_session_required");
 const result=await fetch(`/api/admin/session?probe=meta-omnichannel-pilot&eventId=${encodeURIComponent(eventId)}`,{method:payload?"POST":"GET",headers:{authorization:`Bearer ${token}`,...(payload?{"content-type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
 const body=await result.json();if(!result.ok&&!body.outcomes)throw new Error(body.error||"meta_pilot_unavailable");return body;
}
export function MetaOmnichannelPilot({authorized}:{authorized:boolean}){
 const [selected,setSelected]=useState(choices[0].id),[preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const load=async()=>{setBusy(true);setPreview(null);setMessage("");try{setPreview(await request(selected) as Preview);}catch(e){setMessage(e instanceof Error?e.message:"meta_pilot_unavailable");}finally{setBusy(false);}};
 const publish=async(mode:"feeds"|"stories")=>{if(!preview?.ready||busy)return;setBusy(true);setMessage("");try{const result=await request(selected,{mode,confirm:true,fingerprint:preview.card.fingerprint});setMessage(JSON.stringify(result.outcomes));setPreview(await request(selected) as Preview);}catch(e){setMessage(e instanceof Error?e.message:"meta_pilot_unavailable");setPreview(null);}finally{setBusy(false);}};
 const feedsDone=preview?.records.some(x=>x.placement==="facebook_feed"&&x.status==="published")&&preview.records.some(x=>x.placement==="instagram_feed"&&x.status==="published");
 const blocked=preview?.records.some(x=>x.status==="needs_review"||x.status==="claimed"||x.status==="uploaded");
 return <article className="admin-login-card admin-integration-row"><div className="admin-integration-copy">
 <strong>Meta: Facebook + Instagram</strong><p>One approval, separate provider receipts. Preview does not publish.</p>
 <select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setPreview(null);setMessage("");}}>{choices.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select>
 <button className="admin-integration-action" type="button" disabled={!authorized||busy} onClick={()=>void load()}>Preview Meta</button>
 {preview&&<div><img src={preview.card.imageUrl} alt="Feed cover" style={{width:240,maxWidth:"100%"}}/>{preview.card.storyUrl&&<img src={preview.card.storyUrl} alt="Story cover" style={{width:135,maxWidth:"100%"}}/>}<p style={{whiteSpace:"pre-line"}}>{preview.card.caption}</p><p>Expiry: {new Date(preview.card.expiresAt).toLocaleString("cs-CZ",{timeZone:"Europe/Prague"})}</p><p>{preview.ready?"Facebook + Instagram binding verified":"Meta credentials / permissions not verified"}</p>
 <ul>{preview.records.map(x=><li key={x.placement}>{x.placement}: {x.status} {x.provider_id}</li>)}</ul>
 {!feedsDone&&<button type="button" disabled={!preview.ready||busy||blocked} onClick={()=>void publish("feeds")}>Publish to Facebook, then Instagram</button>}
 {feedsDone&&preview.card.storyUrl&&<button type="button" disabled={!preview.ready||busy||blocked} onClick={()=>void publish("stories")}>Publish both Stories</button>}</div>}
 {message&&<p role="status">{message}</p>}
 </div></article>;
}
