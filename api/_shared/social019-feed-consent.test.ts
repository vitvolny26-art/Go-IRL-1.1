import {createHash} from 'node:crypto';
import {describe,it,expect,vi} from 'vitest';
import {handleSocial019Consent,parseSocial019Input} from './social019-feed-consent';
const jpeg=Buffer.from([255,216,255,217]);const canonical='https://go-irl.fun/master/massage/viktor/cs';
const base={action:'social019_prepare',confirmed:true,consentVersion:'meta-social-feed-only-lifetime-v1',profileId:'11111111-1111-4111-8111-111111111111',expectedOwner:'owner',canonical,caption:'Masáže od 500 Kč\n'+canonical,jpegBase64:jpeg.toString('base64'),feedSha256:createHash('sha256').update(jpeg).digest('hex')};
describe('prepared owner consent intake',()=>{
 it('rejects altered hash or invalid link',()=>{expect(parseSocial019Input(base)?.profileId).toBe(base.profileId);expect(parseSocial019Input({...base,feedSha256:'a'.repeat(64)})).toBeNull();expect(parseSocial019Input({...base,caption:base.caption+' https://example.com'})).toBeNull();expect(parseSocial019Input({...base,confirmed:false})).toBeNull()});
 it('does not contact DB for non-superadmin',async()=>{const factory=vi.fn(()=>{throw Error('not called')});const r=await handleSocial019Consent(base,{ok:true,userKey:'owner',role:'admin',subject:'u'},factory);expect(r.status).toBe(403);expect(factory).not.toHaveBeenCalled()});
});
