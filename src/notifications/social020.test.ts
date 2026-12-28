import {describe,it,expect} from 'vitest';
import {buildEventNotificationText} from './message-builder';
import {buildEventNotificationOpenUrl} from './repository';
import {buildEventNotificationTelegramReplyMarkup} from './telegram-reply-markup';
import type {EventNotificationDelivery} from './types';
const d:EventNotificationDelivery={id:'fixture',userKey:'fixture-owner',kind:'services.promotion_consent_requested',payload:{title:{ru:'Откройте Моя страница и подтвердите или отклоните готовую публикацию.'},openPath:'/beauty/workspace'},attemptCount:1,provider:'telegram',recipientId:'1234',language:'ru',openUrl:'https://go-irl.fun/beauty/workspace'};
describe('lifetime request notification',()=>{it('uses exact private master link and no publication command',()=>{expect(buildEventNotificationText(d)).toBe(d.payload.title?.ru);expect(buildEventNotificationOpenUrl('https://go-irl.fun',d.payload,null)).toBe(d.openUrl);expect(buildEventNotificationTelegramReplyMarkup(d,d.openUrl)).toEqual({inline_keyboard:[[{text:'Открыть GO IRL',url:d.openUrl}]]})});});
