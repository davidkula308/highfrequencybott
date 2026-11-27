import { z } from "zod";

const tenantMapping=z.object({ok:z.literal(true),tenantId:z.string().uuid(),appId:z.literal("remote"),subjectId:z.string(),installationId:z.string().nullable().optional(),licenseId:z.string().uuid().nullable().optional(),accountRef:z.string().nullable().optional()});

export async function resolveTenant(input:{licenseId:string;deviceId:string}){
 const base=(process.env["TENANT_AUTHORITY_URL"]??"").replace(/\/+$/,""),key=process.env["REMOTE_TENANT_RELAY_KEY"];
 if(!base||!key)throw new Error("Tenant authority is not configured");
 const r=await fetch(`${base}/api/public/tenants/resolve`,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},body:JSON.stringify({app:"remote",subjectId:input.licenseId,licenseId:input.licenseId,installationId:input.deviceId}),signal:AbortSignal.timeout(8000),redirect:"manual"});
 if(r.status===404)return null;if(!r.ok)throw new Error("Tenant authority unavailable");
 const p=tenantMapping.safeParse(await r.json().catch(()=>null));return p.success?p.data:null;
}
