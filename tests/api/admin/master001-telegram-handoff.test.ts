import {describe,expect,it,vi} from 'vitest';
import {handleCabinetHandoff} from '../../../api/_shared/master001-cabinet-handoff';
import type {AuthorizedAdmin} from '../../../api/_shared/admin-authorization';
const admin={role:'superadmin',userKey:'fixture-admin'} as AuthorizedAdmin;
const id='11111111-1111-4111-8111-111111111111';
const candidate='22222222-2222-4222-8222-222222222222';
const identity='33333333-3333-4333-8333-333333333333';
const transferId='44444444-4444-4444-8444-444444444444';
const body={action:'master001_prepare_telegram_handoff',confirmed:true,profileId:id,expectedOwner:'fixture-owner',expectedRevision:'2026-12-29T00:00:00Z',candidateId:candidate,telegramIdentityId:identity,telegramId:'700000001'};
describe('Telegram administrator handoff boundary',()=>{
 it('passes immutable verified identity selector to service RPC; returns locator not token',async()=>{
  const rpc=vi.fn(async(name:string,args:Record<string,unknown>)=>({data:[{status:'prepared',transfer_id:transferId,expires_at:'2026-12-31T00:00:00Z'}],error:name==='go_irl_admin_prepare_master001_telegram_handoff'&&args.p_telegram_id===body.telegramId?null:new Error('bad RPC')}));
  const r=await handleCabinetHandoff(body,admin,rpc);
  expect(r.status).toBe(200);
  expect(r.payload).toHaveProperty('claimUrl','https://t.me/GOirl_bot?startapp=m1-claim-'+transferId);
  expect(rpc).toHaveBeenCalledWith('go_irl_admin_prepare_master001_telegram_handoff',expect.objectContaining({p_candidate_id:candidate,p_telegram_identity_id:identity,p_telegram_id:'700000001',p_superadmin_user_key:admin.userKey}));
  expect(JSON.stringify(r.payload)).not.toContain(String(rpc.mock.calls[0][1].p_token_hash));
 });
 it('denies ordinary admin or invalid recipient identity before RPC',async()=>{
  const rpc=vi.fn();
  expect((await handleCabinetHandoff(body,{...admin,role:'admin'},rpc)).status).toBe(403);
  expect((await handleCabinetHandoff({...body,telegramId:'@wrong'},admin,rpc)).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
 });
});
