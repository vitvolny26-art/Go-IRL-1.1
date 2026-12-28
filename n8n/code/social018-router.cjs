/* SOCIAL018 bounded routing candidate. Integrate in the existing master-bot
 * ingress only after exact active-version readback, drain, and separate approval.
 * This module performs no I/O and cannot trigger either workflow. */
const LEGACY='ZPqiy2KJh1xRlkd7',COMPACT='QB8oxmHXPFrBcGLi';
function selectSocialRoute(input,state){
 const ready=state?.enabled===true&&state?.backendVersion===2&&state?.legacyPreparedDrained===true&&state?.legacyReviewIntakePaused===true&&state?.compactWorkflowReady===true;
 if(input?.callback_query){
  const q=input.callback_query,m=q.message;
  const match=String(q.data??'').match(/^(s0|s18):[pe]:([a-zA-Z0-9_-]{8,48})$/);
  if(!match)return null;
  if(String(q.from?.id)!=='509799028'||q.from?.is_bot!==false||m?.chat?.type!=='private'||String(m.chat.id)!=='509799028'||m.from?.username!=='go_irl_master_bot'||m.from?.is_bot!==true||!Number.isSafeInteger(m.message_id))return null;
  if(match[1]==='s18')return ready&&/^s0review-\d{1,20}$/.test(match[2])?COMPACT:null;
  // Old callbacks never fall through to the compact publisher. Legacy review
  // intake must be drained before the switch, so freeze stale legacy decisions.
  return state?.enabled===true?null:LEGACY;
 }
 if(input?.mode==='prepared-master-feed-v1'){
  if(state?.enabled===true)return ready?COMPACT:null;
  return LEGACY;
 }
 // Other categories are retained in SOCIAL000. During compact-only pilot their
 // new review intake is paused, not silently redirected to the master-only graph.
 return state?.enabled===true?null:LEGACY;
}
module.exports={selectSocialRoute,LEGACY,COMPACT};
