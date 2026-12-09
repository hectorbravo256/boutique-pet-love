// TEST only. No production token fallback, no real sales or stock changes.
const SITE="f40e0ed1-16cb-4f7d-a228-5c60cd8bf8c8";
const DB="https://gztsfbdtevhcskdztiiu.supabase.co/rest/v1/rpc/";
const MP="https://api.mercadopago.com";
const reply=(status,data)=>Response.json({test:true,payment_enabled:false,...data},{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const validUrl=(value,id)=>{try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&["sandbox.mercadopago.com","sandbox.mercadopago.cl"].includes(u.hostname)&&u.searchParams.get("pref_id")===id;}catch{return false;}};
export function createHandler(fetcher=fetch,env=process.env){return async(req,context)=>{
 if(context?.site?.id!==SITE)return reply(403,{error:"Acceso exclusivo TEST"});
 if(req.method!=="POST")return reply(405,{error:"Método no permitido"});
 try{
 const scope=req.headers.get("X-Test-Guest-Scope")||"";
 const raw=await req.text();if(raw.length>500)return reply(413,{error:"Solicitud demasiado extensa"});
 let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:"Solicitud inválida"});}
 const order=body?.order_id;
 if(!/^[0-9a-f]{64}$/.test(scope)||new Set(scope).size<8||typeof order!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(order))return reply(400,{error:"Pedido TEST inválido"});
 const origin=new URL(req.url).origin;
 if(!/^https:\/\/(?:[a-z0-9-]+--)?boutique-pet-love-test\.netlify\.app$/.test(origin))return reply(403,{error:"Origen TEST inválido"});
 const token=env.MP_TEST_ACCESS_TOKEN, seller=env.MP_TEST_SELLER_ID, dbKey=env.BPL_TEST_SUPABASE_SERVICE_ROLE_KEY;
 if(env.MP_TEST_ENABLED!=="true"||!token||!dbKey||!/^[0-9]+$/.test(seller||""))return reply(503,{error:"Mercado Pago Sandbox aún no configurado. No se ha iniciado ningún pago."});
 const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 const rpc=async(name,payload)=>fetcher(DB+name,{method:"POST",headers:{apikey:dbKey,Authorization:"Bearer "+dbKey,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(3000),redirect:"error"});
 // A token prefix alone does not prove that the seller is a test user.
 const me=await fetcher(MP+"/users/me",{headers,signal:AbortSignal.timeout(3000),redirect:"error"});
 if(!me.ok)return reply(503,{error:"No se pudo verificar la cuenta de prueba."});
 const u=await me.json();
 if(String(u.id)!==seller||u.site_id!=="MLC"||!Array.isArray(u.tags)||!u.tags.includes("test_user"))return reply(403,{error:"Cuenta no verificada como vendedor TEST de Chile. Bloqueado."});
 const claim=await rpc("test_mp_preference_claim",{p_scope:scope,p_order:order});
 if(!claim.ok)return reply(claim.status===404?404:claim.status===409?409:503,{error:"Reserva TEST inexistente, vencida o no disponible."});
 const d=await claim.json();
 if(!Number.isSafeInteger(d.total)||d.total<=0||!Number.isFinite(Date.parse(d.expires_at))||Date.parse(d.expires_at)<=Date.now())return reply(503,{error:"Reserva TEST inválida."});
 if(d.state==="ready"&&validUrl(d.sandbox_url,d.preference_id))return reply(200,{order_id:order,preference_id:d.preference_id,sandbox_url:d.sandbox_url,replayed:true,total:d.total});
 if(d.claimed!==true||d.state!=="creating")return reply(409,{error:"Preferencia TEST en revisión. No se creará otra automáticamente."});
 // Never send customer contact data or use the existing production success route.
 const back=origin+"/checkout?mp_test_return=1";
 const p=await fetcher(MP+"/checkout/preferences",{method:"POST",headers,redirect:"error",signal:AbortSignal.timeout(4000),body:JSON.stringify({items:[{id:order,title:"Boutique Pet Love - pedido TEST",currency_id:"CLP",quantity:1,unit_price:d.total}],external_reference:order,expires:true,expiration_date_from:new Date().toISOString(),expiration_date_to:d.expires_at,back_urls:{success:back,pending:back,failure:back},notification_url:"https://boutique-pet-love-test.netlify.app/.netlify/functions/test-mp-notification?source_news=webhooks",metadata:{environment:"test",order_id:order}})});
 if(!p.ok)return reply(503,{error:"Preferencia TEST en revisión. No se repetirá automáticamente."});
 const pref=await p.json();
 if(typeof pref.id!=="string"||String(pref.collector_id)!==seller||!validUrl(pref.sandbox_init_point,pref.id)||pref.external_reference!==order)return reply(503,{error:"Respuesta Sandbox no verificable. No se abrirá el pago."});
 const done=await rpc("test_mp_preference_finish",{p_order:order,p_id:pref.id,p_url:pref.sandbox_init_point});
 if(!done.ok||await done.json()!==true)return reply(503,{error:"Preferencia TEST en revisión. No se repetirá automáticamente."});
 return reply(200,{order_id:order,preference_id:pref.id,sandbox_url:pref.sandbox_init_point,total:d.total,replayed:false});
 }catch{return reply(503,{error:"Sandbox no disponible. No se repetirá una creación incierta."});}
};}
export default createHandler();
