import {test,expect,vi,afterEach} from 'vitest';
import {productionBeautyContactDependencies} from './beauty-contact-production';
import {handleBeautyContactPublication} from './beauty-contact-publication';
const url='https://go-irl.fun/api/masters-contacts?profileId=00000000-0000-4000-8000-000000000001';
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});
test('invalid request and unauthenticated PUT require no config or network',async()=>{
 vi.stubEnv('MASTERS_PUBLIC_CONTACTS_STORE_URL','');
 vi.stubEnv('MASTERS_PUBLIC_CONTACTS_STORE_SECRET','');
 const deps=productionBeautyContactDependencies();
 expect((await handleBeautyContactPublication(new Request('https://go-irl.fun/api/masters-contacts'),deps)).status).toBe(400);
 expect((await handleBeautyContactPublication(new Request(url,{method:'PUT',body:'[]'}),deps)).status).toBe(401);
});
test('GET works without auth setup when store config is valid',async()=>{
 vi.stubEnv('SUPABASE_URL','invalid-not-a-url');
 vi.stubEnv('MASTERS_PUBLIC_CONTACTS_STORE_URL','https://fixture.invalid/contacts');
 vi.stubEnv('MASTERS_PUBLIC_CONTACTS_STORE_SECRET','synthetic-test-secret-at-least-32-chars');
 const f=vi.fn(async()=>new Response('{"contacts":[]}',{status:200}));
 vi.stubGlobal('fetch',f);
 const r=await handleBeautyContactPublication(new Request(url),productionBeautyContactDependencies());
 expect(r.status).toBe(200);expect(await r.json()).toEqual({contacts:[]});expect(f).toHaveBeenCalledTimes(1);
});
test('missing store config logs key only, fails closed',async()=>{
 vi.stubEnv('MASTERS_PUBLIC_CONTACTS_STORE_URL','');
 const log=vi.spyOn(console,'error').mockImplementation(()=>{});
 const r=await handleBeautyContactPublication(new Request(url),productionBeautyContactDependencies());
 expect(r.status).toBe(503);expect(log).toHaveBeenCalledWith('masters_contacts_config_missing','MASTERS_PUBLIC_CONTACTS_STORE_URL');
});
test('wrong auth remains fail closed and never reaches store',async()=>{
 vi.stubEnv('SUPABASE_URL','invalid-not-a-url');
 vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','synthetic-anon');
 const f=vi.fn();vi.stubGlobal('fetch',f);
 const log=vi.spyOn(console,'error').mockImplementation(()=>{});
 const r=await handleBeautyContactPublication(new Request(url,{method:'PUT',headers:{authorization:'Bearer synthetic'},body:'[]'}),productionBeautyContactDependencies());
 expect(r.status).toBe(503);expect(f).not.toHaveBeenCalled();expect(log).toHaveBeenCalledWith('masters_contacts_auth_client_init_failed');
});
