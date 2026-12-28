/* Recovery classifier for an EXACT execution readback, not a Telegram sender.
 * A missing receipt is ambiguous: Telegram has no client idempotency key.
 * Never infer a message ID, retry sendPhoto/sendMessage, or delete unrelated chat.
 */
const confirmed=m=>m?.chat?.type==='private'&&String(m.chat.id)==='509799028'&&m.from?.username==='go_irl_master_bot'&&m.from?.is_bot===true&&Number.isSafeInteger(m.message_id)&&m.message_id>0;
function classifyPreviewRecovery({slot,card,photo,notice,approvalRow,relayCount}){
 const blocked={action:'manual_reconciliation',resend:false,deleteIds:[]};
 if(!slot?.review_key||slot.event_id!==card?.id||slot.revision!==card.revision||slot.review_key!==card.reviewKey||!/^s0review-\d{1,20}$/.test(card.reviewKey)||card.preparedFeed!==true||card.publicationAllowed!==false||!/^[a-f0-9]{64}$/.test(card.feedSha256)||relayCount!==0)return blocked;
 if(approvalRow){if(approvalRow.review_key===slot.review_key&&approvalRow.event_id===slot.event_id&&approvalRow.revision===slot.revision&&approvalRow.status==='c18_awaiting'&&confirmed(notice)&&String(notice.message_id)===String(approvalRow.decision_message_id))return {action:'edit_existing_keyboard',decisionId:String(notice.message_id),resend:false,deleteIds:[]};return blocked;}
 if(confirmed(photo)&&confirmed(notice)&&notice.message_id>photo.message_id)return {action:'restore_exact_review_row_then_edit_keyboard',previewId:String(photo.message_id),decisionId:String(notice.message_id),resend:false,deleteIds:[]};
 // With only photo confirmed, even the notice may have been delivered. Manual
 // owner verification is required; do not delete the known photo automatically.
 return blocked;
}
module.exports={classifyPreviewRecovery};
