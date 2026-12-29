// Invoked only after Telegram's webhook secret has been verified by the existing entrypoint.
type Query = {
  id?: string;
  data?: string;
  from?: { id?: number; is_bot?: boolean };
  message?: { message_id?: number; chat?: { id?: number; type?: string }; from?: { is_bot?: boolean } };
};
type Db = { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> };
type Telegram = <T>(method: string, body: Record<string, unknown>) => Promise<T>;
const pattern = /^m1:([ar]):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
export async function handleMaster001TelegramDecision({supabase,telegramApi,callbackQuery}:{supabase:Db;telegramApi:Telegram;callbackQuery:Query}) {
  if(typeof callbackQuery.data!=="string" || !callbackQuery.data.startsWith("m1:")) return {handled:false} as const;
  const parsed=pattern.exec(callbackQuery.data), actor=callbackQuery.from?.id, message=callbackQuery.message;
  const answer=async(text:string,alert=false)=>{
    if(callbackQuery.id)try{await telegramApi("answerCallbackQuery",{callback_query_id:callbackQuery.id,text,show_alert:alert});}catch{/* delivery not authority */}
  };
  if(!parsed||!callbackQuery.id||!Number.isSafeInteger(actor)||Number(actor)<=0||callbackQuery.from?.is_bot===true
   ||message?.chat?.type!=="private"||message.chat.id!==actor||message.from?.is_bot!==true
   ||!Number.isSafeInteger(message.message_id)||Number(message.message_id)<=0) {
    await answer("Недоступное действие.",true);return {handled:true,outcome:"invalid"} as const;
  }
  try {
    const result=await supabase.rpc("master001_telegram_decide",{
      p_request_id:parsed[2],p_action:parsed[1]==="a"?"approve":"reject",p_telegram_user_id:String(actor),p_message_id:String(message.message_id)
    });
    const status=result.error?null:result.data;
    if(status!=="approved"&&status!=="rejected"){
      await answer("Не удалось подтвердить. Проверьте актуальную заявку в Admin.",true);
      return {handled:true,outcome:"not_applied"} as const;
    }
    await answer(status==="approved"?"Кабинет подтверждён.":"Заявка отклонена.");
    try{await telegramApi("editMessageReplyMarkup",{chat_id:actor,message_id:message.message_id,reply_markup:{inline_keyboard:[]}});}catch{/* exact DB decision remains authoritative */}
    return {handled:true,outcome:status} as const;
  }catch{
    await answer("Не удалось подтвердить. Проверьте Admin.",true);
    return {handled:true,outcome:"not_applied"} as const;
  }
}
