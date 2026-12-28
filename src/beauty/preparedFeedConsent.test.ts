import {describe,it,expect} from 'vitest';
import {canConfirmFeedConsent,consentAssetPath,type PreparedFeedConsent} from './PreparedFeedConsentPanel';
const row:PreparedFeedConsent={id:'11111111-1111-4111-8111-111111111111',consent_version:'meta-social-feed-only-lifetime-v1',feed_sha256:'a'.repeat(64),caption:'example',caption_sha256:'b'.repeat(64),expires_at:'2027-01-01',consented_at:null,revoked_at:null,is_current:true};
describe('prepared feed consent UI guard',()=>{
 it('requires explicit checkbox and verified immutable preview',()=>{expect(canConfirmFeedConsent(row,true,true,false)).toBe(true);expect(canConfirmFeedConsent(row,false,true,false)).toBe(false);expect(canConfirmFeedConsent(row,true,false,false)).toBe(false);expect(canConfirmFeedConsent(row,true,true,true)).toBe(false)});
 it('cannot accept stale or repeated consent',()=>{expect(canConfirmFeedConsent({...row,is_current:false},true,true,false)).toBe(false);expect(canConfirmFeedConsent({...row,revoked_at:'now'},true,true,false)).toBe(false);expect(canConfirmFeedConsent({...row,consented_at:'now'},true,true,false)).toBe(false)});
 it('accepts only scoped path components',()=>{expect(consentAssetPath(row.id,row.feed_sha256)).toBe(`social-consent/${row.id}/${row.feed_sha256}.jpg`);expect(consentAssetPath('../somewhere',row.feed_sha256)).toBeNull();expect(consentAssetPath(row.id,'../bad')).toBeNull()});
});
