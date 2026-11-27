export type TenantContext={tenantId:string;appId:'remote';licenseId:string;installationId:string};
export function assertTenantOwned(context:TenantContext,resourceTenantId:string|null|undefined){if(!context.tenantId||!resourceTenantId||context.tenantId!==resourceTenantId)throw new Error('Cross-tenant resource access denied');return true;}
export function tenantCacheKey(context:TenantContext,kind:string){return `remote:${context.tenantId}:${context.installationId}:${kind}`;}
