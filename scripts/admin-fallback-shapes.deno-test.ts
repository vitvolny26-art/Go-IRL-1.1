import {Chat,User,Message} from 'jsr:@mtcute/core@0.32.2';
import {normalizeActor,normalizeChat,normalizeMessages} from './admin-fallback-normalize.ts';
const assert={equal:(a:unknown,b:unknown)=>{if(!Object.is(a,b))throw Error('not equal')},deepEqual:(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('not deep equal')},throws:(fn:()=>unknown)=>{let ok=false;try{fn()}catch{ok=true}if(!ok)throw Error('expected throw')}};
const rawUser = {_: 'user',id:54321,bot:true,min:false};
const rawOperator = {_: 'user',id:12345,bot:false,min:false};
const rawChat = {_: 'channel',id:1234567890,min:false,accessHash:1n,creator:false,megagroup:true,adminRights:{_:'chatAdminRights',deleteMessages:true}};
const peers={user(id:number){if(id!==rawUser.id)throw Error('unexpected user');return rawUser},chat(id:number){if(id!==rawChat.id)throw Error('unexpected chat');return rawChat}};
const raw = {_: 'message',id:94,peerId:{_:'peerChannel',channelId:1234567890},fromId:{_:'peerUser',userId:54321},pinned:false,replyMarkup:{_:'replyInlineMarkup',rows:[{_:'keyboardButtonRow',buttons:[{_:'keyboardButtonUrl',url:'https://t.me/GOirl_bot?startapp=city-poster-fixture-post'},{_:'keyboardButtonUrl',url:'https://t.me/share/url?url='+encodeURIComponent('https://t.me/GoIRL_Test/94')}]}]}};
Deno.test('actual mtcute User, Chat wrappers normalize with marked numeric ID',()=>{
 assert.deepEqual(normalizeActor(new User(rawOperator as never)),{id:12345,isBot:false});
 assert.deepEqual(normalizeActor(new User(rawUser as never)),{id:54321,isBot:true});
 assert.deepEqual(normalizeChat(new Chat(rawChat as never)),{id:-1001234567890,isCreator:false,isAdmin:true,canDelete:true});
});
Deno.test('actual mtcute Message and synthetic peer resolver preserve exact bot origin and URLs',()=>{
 const [m]=normalizeMessages([new Message(raw as never,peers as never)]);
 assert.equal(m?.id,94);assert.equal(m?.senderId,54321);assert.equal(m?.chatId,-1001234567890);assert.equal(m?.urls.length,2);
});
Deno.test('actual wrapped pinned, anonymous, service or malformed object rejected',()=>{
 const [pinned]=normalizeMessages([new Message({...raw,pinned:true} as never,peers as never)]);assert.equal(pinned?.isPinned,true);
 assert.throws(()=>normalizeMessages([new Message({...raw,fromId:undefined} as never,peers as never)]));
 assert.throws(()=>normalizeMessages([new Message({...raw,_:'messageService'} as never,peers as never)]));
 assert.throws(()=>normalizeMessages([new Message({...raw,replyMarkup:undefined} as never,peers as never)]));
});
Deno.test('actual wrapper null is absent; duplicate is rejected',()=>{assert.deepEqual(normalizeMessages([null]),[null]);assert.throws(()=>normalizeMessages([null,null]));});
