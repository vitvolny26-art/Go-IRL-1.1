import {beforeEach,describe,expect,it,vi} from 'vitest';
const {session,rpc}=vi.hoisted(()=>({session:vi.fn(),rpc:vi.fn()}));
vi.mock('../authSession',()=>({getCurrentAuthSession:session}));
vi.mock('../supabase',()=>({supabase:{rpc}}));
vi.mock('./beautyWorkspaceOwnerTransfer',()=>({isMaster001OwnerRequestId:(v:string)=>/^[a-f0-9-]{36}$/.test(v)}));
import {requestTelegramHandoff} from './master001TelegramHandoff';
const requestId='11111111-1111-4111-8111-111111111111';
const profileId='22222222-2222-4222-8222-222222222222';
describe('Telegram targeted transfer client',()=>{
 beforeEach(()=>{vi.clearAllMocks();session.mockReturnValue({source:'trusted-telegram',accessToken:'fixture'});});
 it('requires trusted Telegram, never Google or raw link',async()=>{
   session.mockReturnValue({source:'trusted-provider',accessToken:'fixture'});
   await expect(requestTelegramHandoff(requestId,'claim')).rejects.toThrow('invalid');
   expect(rpc).not.toHaveBeenCalled();
 });
 it('passes only request locator and action, verifies exact response',async()=>{
   rpc.mockResolvedValue({data:[{status:'pending_superadmin',transfer_id:requestId,profile_id:profileId}],error:null});
   expect(await requestTelegramHandoff(requestId,'claim')).toEqual({status:'pending_superadmin'});
   expect(rpc).toHaveBeenCalledWith('master001_telegram_handoff_action',{p_request_id:requestId,p_action:'claim'});
 });
 it('rejects mismatched receipt or changed session',async()=>{
   rpc.mockResolvedValue({data:[{status:'approved',transfer_id:profileId,profile_id:profileId}],error:null});
   await expect(requestTelegramHandoff(requestId,'status')).rejects.toThrow();
   session.mockReturnValueOnce({source:'trusted-telegram',accessToken:'a'}).mockReturnValueOnce({source:'trusted-telegram',accessToken:'b'});
   await expect(requestTelegramHandoff(requestId,'status')).rejects.toThrow('unavailable');
 });
});
