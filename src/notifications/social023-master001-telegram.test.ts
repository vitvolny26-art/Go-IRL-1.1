import {describe,it,expect,vi} from 'vitest';
import {handleMaster001TelegramDecision} from '../../supabase/functions/telegramEventSupergroup/master001TelegramDecision';
import {buildEventNotificationTelegramReplyMarkup} from './telegram-reply-markup';
import type {EventNotificationDelivery} from './types';
const id='11111111-1111-4111-8111-111111111111';
const callback={id:'fixture',data:'m1:a:'+id,from:{id:10001,is_bot:false},message:{message_id:77,chat:{id:10001,type:'private'},from:{is_bot:true}}};
const input={id:'fixture',userKey:'admin-fixture',kind:'services.master001_owner_confirmation',payload:{ownerRequestId:id,master001DecisionEnabled:true,openPath:'/admin?beauty_transfer='+id,title:{ru:'Мастер подтвердил'}},provider:'telegram',recipientId:'10001',language:'ru',attemptCount:1,openUrl:'https://go-irl.fun/admin?beauty_transfer='+id} as EventNotificationDelivery;
describe('SOCIAL023 exact Telegram cabinet confirmation',()=>{
 it('restricted callback keyboard only for exact flagged request',()=>{
   const markup=buildEventNotificationTelegramReplyMarkup(input,input.openUrl);
   expect(markup.inline_keyboard[0]).toEqual([{text:'Подтвердить кабинет',callback_data:'m1:a:'+id},{text:'Отклонить',callback_data:'m1:r:'+id}]);
   expect('m1:a:'.length+id.length).toBeLessThan(64);
   for(const payload of [{...input.payload,master001DecisionEnabled:false},{...input.payload,openPath:'/admin'},{...input.payload,ownerRequestId:'wrong'}]){
     expect(JSON.stringify(buildEventNotificationTelegramReplyMarkup({...input,payload},input.openUrl))).not.toContain('callback_data');
   }
 });
 it('passes exact private Telegram sender and message receipt to service-only SQL',async()=>{
   const rpc=vi.fn().mockResolvedValue({data:'approved',error:null}), telegram=vi.fn().mockResolvedValue(true);
   const r=await handleMaster001TelegramDecision({supabase:{rpc},telegramApi:telegram,callbackQuery:callback});
   expect(r).toEqual({handled:true,outcome:'approved'});
   expect(rpc).toHaveBeenCalledWith('master001_telegram_decide',{p_request_id:id,p_action:'approve',p_telegram_user_id:'10001',p_message_id:'77'});
   expect(telegram).toHaveBeenCalledWith('editMessageReplyMarkup',{chat_id:10001,message_id:77,reply_markup:{inline_keyboard:[]}});
 });
 it('blocks forwarded/group/bot or malformed callbacks before RPC',async()=>{
   const rpc=vi.fn(),telegram=vi.fn().mockResolvedValue(true);
   for(const c of [{...callback,message:{...callback.message,chat:{id:-10001,type:'group'}}},{...callback,message:{...callback.message,chat:{id:10002,type:'private'}}},{...callback,from:{id:10001,is_bot:true}},{...callback,message:{...callback.message,from:{is_bot:false}}},{...callback,data:'m1:a:invalid'}]){
     expect(await handleMaster001TelegramDecision({supabase:{rpc},telegramApi:telegram,callbackQuery:c})).toMatchObject({handled:true,outcome:'invalid'});
   }
   expect(rpc).not.toHaveBeenCalled();
   expect(await handleMaster001TelegramDecision({supabase:{rpc},telegramApi:telegram,callbackQuery:{...callback,data:'s18:a:fixture'}})).toEqual({handled:false});
 });
 it('checks SQL outcome rather than assuming success, does not remove buttons on failure',async()=>{
   const rpc=vi.fn().mockResolvedValue({data:'invalid',error:null}),telegram=vi.fn().mockResolvedValue(true);
   expect(await handleMaster001TelegramDecision({supabase:{rpc},telegramApi:telegram,callbackQuery:callback})).toMatchObject({outcome:'not_applied'});
   expect(telegram).toHaveBeenCalledTimes(1);expect(telegram.mock.calls[0][0]).toBe('answerCallbackQuery');
 });
});
