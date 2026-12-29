import {beforeEach,describe,expect,it,vi} from 'vitest';
const rpc=vi.hoisted(()=>vi.fn());const hashToken=vi.hoisted(()=>vi.fn(async()=> 'f'.repeat(64)));
vi.mock('../supabase',()=>({supabase:{rpc}}));
vi.mock('./beautyWorkspaceOwnerTransfer',()=>({isMaster001OwnerRequestId:(v:string)=>v.includes('-'),hashBeautyWorkspaceOwnerTransferToken:hashToken}));
vi.mock('./beautyWorkspaceAccountSession',()=>({assertBeautyWorkspaceScope:vi.fn()}));
vi.mock('./beautyWorkspaceSupabase',()=>({beautyWorkspaceSupabase:vi.fn()}));
import {acceptHandoffFeed,getHandoffFeedOffer} from './Master001RetainedFeed';
const transferId='11111111-1111-4111-8111-111111111111',campaignId='22222222-2222-4222-8222-222222222222';
const offer={required:true,accepted:false,transferId,campaignId,feedSha256:'a'.repeat(64),captionSha256:'b'.repeat(64),caption:'Exact public caption'};
describe('MASTER001 already-published feed retention',()=>{
 beforeEach(()=>{rpc.mockReset();hashToken.mockClear();});
 it('requires explicit exact consent for a targeted request',async()=>{rpc.mockResolvedValueOnce({data:offer,error:null});expect(await getHandoffFeedOffer(transferId)).toEqual(offer);expect(rpc).toHaveBeenCalledWith('master001_get_handoff_feed_offer',{p_request_id:transferId,p_token_hash:null});});
 it('never sends a raw link token to the read RPC',async()=>{rpc.mockResolvedValueOnce({data:{required:false},error:null});const token='A'.repeat(43);expect(await getHandoffFeedOffer(token)).toEqual({required:false});expect(hashToken).toHaveBeenCalledWith(token);expect(rpc).toHaveBeenCalledWith('master001_get_handoff_feed_offer',{p_request_id:null,p_token_hash:'f'.repeat(64)});});
 it('fails closed for malformed offer, nonboolean proof or auth error',async()=>{rpc.mockResolvedValueOnce({data:{...offer,feedSha256:'wrong'},error:null});await expect(getHandoffFeedOffer(transferId)).rejects.toThrow();rpc.mockResolvedValueOnce({data:{...offer,accepted:'true'},error:null});await expect(getHandoffFeedOffer(transferId)).rejects.toThrow();rpc.mockResolvedValueOnce({data:null,error:{message:'denied'}});await expect(getHandoffFeedOffer(transferId)).rejects.toThrow();});
 it('accepts only exact campaign and hashes, not a new posting command',async()=>{rpc.mockResolvedValueOnce({data:true,error:null});await acceptHandoffFeed(offer);expect(rpc).toHaveBeenCalledWith('master001_accept_handoff_feed',{p_transfer_id:transferId,p_campaign_id:campaignId,p_feed_hash:offer.feedSha256,p_caption_hash:offer.captionSha256});rpc.mockResolvedValueOnce({data:false,error:null});await expect(acceptHandoffFeed(offer)).rejects.toThrow();});
});
