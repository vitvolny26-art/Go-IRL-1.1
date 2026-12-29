import {describe,it,expect,vi} from 'vitest';
import {EventNotificationDispatcher} from './dispatcher';
import {runEventNotificationWorker} from './worker';
import type {EventNotificationDelivery} from './types';
import {buildEventNotificationOpenUrl} from './repository';
const requestId='11111111-1111-4111-8111-111111111111';
const payload={title:{ru:'Подтвердите кабинет'},openPath:'/beauty/claim?owner_request='+requestId};
const delivery:EventNotificationDelivery={id:'fixture',userKey:'owner-fixture',kind:'services.master001_owner_confirmation',payload,attemptCount:1,provider:'telegram',recipientId:'10001',language:'ru',openUrl:buildEventNotificationOpenUrl('https://go-irl.fun',payload,null)};
describe('MASTER001 private Telegram delivery',()=>{
 it('sends exact recipient-bound URL and requires Telegram receipt',async()=>{
   const send=vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true,result:{message_id:7}})));
   const d=new EventNotificationDispatcher({telegramBotToken:'synthetic',graphVersion:'v23.0',fetchImpl:send});
   expect(await d.send(delivery)).toEqual({status:'sent',providerMessageId:'7'});
   const request=JSON.parse(String((send.mock.calls[0][1] as RequestInit).body));
   expect(request).toMatchObject({chat_id:'10001',text:'Подтвердите кабинет',reply_markup:{inline_keyboard:[[{url:'https://go-irl.fun/beauty/claim?owner_request='+requestId}]]}});
   expect(JSON.stringify(request)).not.toContain('owner_transfer=');
 });
 it('never sends through Meta; no receipt is not success',async()=>{
   const send=vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true})));
   const d=new EventNotificationDispatcher({telegramBotToken:'synthetic',graphVersion:'v23.0',fetchImpl:send});
   expect(await d.send({...delivery,provider:'instagram'})).toMatchObject({status:'cancelled'});
   expect(send).not.toHaveBeenCalled();
   expect(await d.send(delivery)).toEqual({status:'failed',errorCode:'telegram_receipt_missing'});
 });
 it.each([['telegram_429','retry'],['telegram_503','failed'],['fetch failed','failed']])('handles %s without duplicate ambiguity',async(error,status)=>{
   const repository={claim:vi.fn().mockResolvedValue([delivery]),finish:vi.fn().mockResolvedValue(undefined)};
   const dispatcher={send:vi.fn().mockRejectedValue(new Error(error))};
   await runEventNotificationWorker(repository as never,dispatcher as never);
   expect(repository.finish).toHaveBeenCalledWith(delivery.id,expect.objectContaining({status}));
 });
});
