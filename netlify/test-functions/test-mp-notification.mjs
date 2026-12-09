import {createHmac,timingSafeEqual} from "node:crypto";
const SITE="f40e0ed1-16cb-4f7d-a228-5c60cd8bf8c8";
const MP="https://api.mercadopago.com";
const DB="https://gztsfbdtevhcskdztiiu.supabase.co/rest/v1/rpc/";
const digits=v=>typeof v==="string"&&/^[0-9]{1,25}$/.test(v);
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const ret=(status,stage)=>{if(stage)console.warn("TEST webhook:",stage);return new Response(null,{status,headers:{"Cache-Control":"no-store"}});};
export function validSignature(req,secret,now=Date.now()){
 const id=new URL(req.url).searchParams.get("data.id"), rid=req.headers.get("x-request-id"), sig=req.headers.get("x-signature")||"";
 const parts=sig.split(",").map(x=>x.trim().split("="));
 if(parts.length!==2||new Set(parts.map(x=>x[0])).size!==2)return false;
 const {ts,v1}=Object.fromEntries(parts);
 if(!digits(id)||!rid||!/^[-a-zA-Z0-9_]{1,200}$/.test(rid)||!/^\d{10}(?:\d{3})?$/.test(ts||"")||! /^[0-9a-f]{64}$/i.test(v1||""))return false;
 const ms=Number(ts)*(ts.length===10?1000:1);
 if(Math.abs(now-ms)>300000)return false;
 const expected=createHmac("sha256",secret).update(`id:${id};request-id:${rid};ts:${ts};`).digest();
 return timingSafeEqual(expected,Buffer.from(v1,"hex"));
}
export function createHandler(fetcher=fetch,env=process.env){return async(req,context)=>{
 if(context?.site?.id!==SITE)return ret(403);
 if(req.method!=="POST")return ret(405);
 const url=new URL(req.url);
 if(url.origin!=="https://boutique-pet-love-test.netlify.app")return ret(403);
 const token=env.MP_TEST_ACCESS_TOKEN,seller=env.MP_TEST_SELLER_ID,key=env.BPL_TEST_SUPABASE_SERVICE_ROLE_KEY,secret=env.MP_TEST_WEBHOOK_SECRET;
 if(env.MP_TEST_ENABLED!=="true"||!token||!key||!secret||!digits(seller))return ret(503,"configuration_unavailable");
 if(!validSignature(req,secret))return ret(401,"signature_invalid");
 try{
 const raw=await req.text();if(raw.length>10000)return ret(413);
 let event;try{event=JSON.parse(raw);}catch{return ret(400);}
 const id=url.searchParams.get("data.id");
 if(event.type!=="payment")return ret(204);
 if(String(event.data?.id)!==id||String(event.user_id)!==seller)return ret(403,"event_identity_mismatch");
 // The notification flag is not authoritative: verify the payment using the TEST seller API.
 if(event.live_mode!==false)console.warn("TEST webhook: event_mode_discrepancy");
 const headers={Authorization:"Bearer "+token};
 const get=async path=>fetcher(MP+path,{headers,signal:AbortSignal.timeout(3000),redirect:"error"});
 const me=await get("/users/me");if(!me.ok)return ret(503,"seller_api_"+me.status);
 const u=await me.json();
 if(String(u.id)!==seller||u.site_id!=="MLC"||!Array.isArray(u.tags)||!u.tags.includes("test_user"))return ret(403,"seller_not_test");
 const res=await get("/v1/payments/"+id);if(!res.ok)return ret(503,"payment_api_"+res.status);
 const p=await res.json();
 // Checkout Pro test sellers use APP_USR credentials; mode alone is not proof of real funds.
 // Only the verified test_user seller, its own payment, and the stored TEST preference may reach the RPC.
 if(p.live_mode!==false&&p.live_mode!==true)return ret(403,"payment_mode_unknown");
 if(p.live_mode===true)console.warn("TEST webhook: test_seller_live_flag");
 if(String(p.id)!==id||String(p.collector_id)!==seller||p.currency_id!=="CLP"||!uuid(p.external_reference)||!Number.isSafeInteger(p.transaction_amount)||p.transaction_amount<=0)return ret(403,"payment_identity_mismatch");
 if(!["approved","pending","in_process","rejected","cancelled","refunded","charged_back","authorized","in_mediation"].includes(p.status))return ret(422);
 const merchant=String(p.order?.id||"");if(!digits(merchant)||p.order?.type!=="mercadopago")return ret(503,"merchant_order_unavailable");
 const mr=await get("/merchant_orders/"+merchant);if(!mr.ok)return ret(503,"merchant_api_"+mr.status);
 const m=await mr.json();
 if(String(m.id)!==merchant||String(m.collector?.id)!==seller||m.external_reference!==p.external_reference||typeof m.preference_id!=="string"||!m.payments?.some(x=>String(x.id)===id))return ret(403,"merchant_identity_mismatch");
 const rpc=await fetcher(DB+"test_mp_payment_apply",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_order:p.external_reference,p_preference:m.preference_id,p_payment:id,p_amount:p.transaction_amount,p_status:p.status}),signal:AbortSignal.timeout(3000),redirect:"error"});
 if(!rpc.ok)return ret(503,"database_rpc_"+rpc.status);
 const d=await rpc.json();if(d.outcome==="mismatch")return ret(403,"database_order_mismatch");return ret(["confirmed","not_paid","review"].includes(d.outcome)?200:503);
 }catch{return ret(503,"unexpected_failure");}
};}
export default createHandler();
