import {describe,it,expect,vi} from 'vitest';
import {EventNotificationDispatcher} from './dispatcher';
import {runEventNotificationWorker} from './worker';
import {buildEventNotificationText} from './message-builder';
import type {EventNotificationDelivery} from './types';
const base:EventNotificationDelivery={id:'fixture',userKey:'fixture-admin',kind:'services.promotion_consent_decided',payload:{title:{ru:'Согласие получено'},openPath:'/admin'},attemptCount:1,provider:'telegram',recipientId:'10002',language:'ru',openUrl:'https://go-irl.fun/admin'};
describe('SOCIAL021 exact receipt delivery',()=>{
 it('uses the approved exact private admin link, and verifies Telegram receipt',async()=>{
  const send=vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true,result:{message_id:7}})));
  const d=new EventNotificationDispatcher({telegramBotToken:'synthetic',graphVersion:'v23.0',fetchImpl:send});
  expect(await d.send(base)).toEqual({status:'sent',providerMessageId:'7'});
  const request=JSON.parse(String((send.mock.calls[0][1] as RequestInit).body));
  expect(request).toMatchObject({chat_id:'10002',text:'Согласие получено',reply_markup:{inline_keyboard:[[{url:'https://t.me/GOirl_bot?startapp=m1-admin'}]]}});
 });
 it('never sends promotion receipts through Meta',async()=>{
  const send=vi.fn();const d=new EventNotificationDispatcher({telegramBotToken:'synthetic',graphVersion:'v23.0',fetchImpl:send});
  expect(await d.send({...base,provider:'instagram'})).toEqual({status:'cancelled',reason:'promotion_consent_requires_telegram'});
  expect(send).not.toHaveBeenCalled();
 });
 it('does not claim sent without provider receipt',async()=>{
  const send=vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true})));
  const d=new EventNotificationDispatcher({telegramBotToken:'synthetic',graphVersion:'v23.0',fetchImpl:send});
  expect(await d.send(base)).toEqual({status:'failed',errorCode:'telegram_receipt_missing'});
 });
 it('localizes direct owner receipt without a publication claim',()=>{expect(buildEventNotificationText({...base,payload:{title:{ru:'Согласие сохранено. Публикация ещё не состоялась.'}}})).toBe('Согласие сохранено. Публикация ещё не состоялась.')});
 it.each([['telegram_429','retry'],['telegram_503','failed'],['fetch failed','failed']])('handles %s without duplicate ambiguity',async(error,status)=>{
  const repository={claim:vi.fn().mockResolvedValue([base]),finish:vi.fn().mockResolvedValue(undefined)};
  const dispatcher={send:vi.fn().mockRejectedValue(new Error(error))};
  await runEventNotificationWorker(repository as never,dispatcher as never);
  expect(repository.finish).toHaveBeenCalledWith(base.id,expect.objectContaining({status}));
 });
});
