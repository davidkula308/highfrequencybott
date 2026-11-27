import {describe,expect,it} from 'vitest';
import {assertTenantOwned,tenantCacheKey} from '@/lib/ownership.server';
const alice={tenantId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',appId:'remote' as const,licenseId:'license-a',installationId:'device-a'};
describe('controller tenant ownership',()=>{it('isolates caches and resources by tenant',()=>{expect(tenantCacheKey(alice,'config')).not.toBe('remote:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb:device-a:config');expect(assertTenantOwned(alice,alice.tenantId)).toBe(true);});it('rejects a foreign tenant command',()=>{expect(()=>assertTenantOwned(alice,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')).toThrow('Cross-tenant resource access denied');});});
