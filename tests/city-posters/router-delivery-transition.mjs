// Pure TEST adapter for delivery receipts. No I/O.
export function buildDeliveryTransition(row, result) {
 const parse=v=>typeof v==='string'?JSON.parse(v):v;
 const s=parse(row.snapshot),o=parse(row.outbox),keys=parse(row.used_keys);
 if(!s||!o||!Array.isArray(keys)||s.queue_id!==row.queue_key||s.snapshot_revision!==row.snapshot_revision||!Number.isSafeInteger(row.state_version)||row.state_version<1||o.status!=='in_flight'||o.claim_id!==row.claim_id||!keys.includes(o.key)||result.claim_id!==o.claim_id||result.owner_chat_id!==o.owner_chat_id)throw Error('DELIVERY_IDENTITY');
 if(!['delivered','unknown','invalid_markup'].includes(result.status))throw Error('DELIVERY_STATUS');
 if(result.status==='delivered'&&(!Number.isSafeInteger(result.message_id)||result.message_id<=0))throw Error('MESSAGE_ID');
 const out={...o,status:result.status};if(result.status==='delivered')out.message_id=result.message_id;
 return {testOnly:true,publicationAllowed:false,rpc:'city_posters_queue_transition',body:{p_queue_key:row.queue_key,p_expected_version:row.state_version,p_expected_revision:row.snapshot_revision,p_new_revision:row.snapshot_revision,p_snapshot:s,p_outbox:out,p_used_keys:keys,p_claim_id:row.claim_id,p_receipt:result.status==='delivered'?{message_id:result.message_id}:{status:result.status}}};
}
