// TEST only: no real payment, stock, sales or customer data.
const SITE="f40e0ed1-16cb-4f7d-a228-5c60cd8bf8c8";
const URL="https://gztsfbdtevhcskdztiiu.supabase.co/rest/v1/rpc/create_simulated_order_test";
const KEY="sb_publishable_ZD7_OVIGDW4jKjvazazm4A_ZU0Gg2vA";
const reply=(status,data)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export function createHandler(fetchRpc=fetch){return async function(req,context){
 if(context?.site?.id!==SITE)return reply(403,{error:"Acceso exclusivo TEST"});
 if(req.method!=="POST")return reply(405,{error:"Método no permitido"});
 try{
 const scope=req.headers.get("X-Test-Guest-Scope")||"",key=req.headers.get("Idempotency-Key")||"";
 if(!/^[0-9a-f]{64}$/.test(scope)||new Set(scope).size<8||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key))return reply(400,{error:"Clave TEST inválida"});
 const raw=await req.text();if(raw.length>16000)return reply(413,{error:"Solicitud demasiado extensa"});
 let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:"JSON inválido"});}
 if(typeof body?.region!=="string"||!Array.isArray(body.items)||body.items.length<1||body.items.length>50)return reply(400,{error:"Carrito inválido"});
 const seen=new Set();for(const i of body.items){if(!Number.isSafeInteger(i?.id)||i.id<=0||!Number.isSafeInteger(i.qty)||i.qty<1||i.qty>1000||!Number.isSafeInteger(i.price)||i.price<1||seen.has(i.id))return reply(400,{error:"Variante, cantidad o precio inválido"});seen.add(i.id);}
 const result=await fetchRpc(URL,{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({p_scope:scope,p_key:key,p_region:body.region,p_items:body.items.map(({id,qty,price})=>({id,qty,price}))}),signal:AbortSignal.timeout(10000)});
 if(!result.ok)return reply([400,409,429].includes(result.status)?result.status:503,{error:result.status===409?"El precio, stock o pedido cambió. Revisa el carrito.":result.status===429?"Límite de pedidos TEST alcanzado.":"No se pudo registrar el pedido TEST"});
 const d=await result.json();if(d?.test!==true||d.payment_enabled!==false||d.status!=="pending_test_payment"||!["reserved","paid_test","cancelled","expired"].includes(d.stock_state)||typeof d.order_id!=="string"||!Number.isSafeInteger(d.total)||d.total<=0)return reply(503,{error:"Respuesta TEST inválida"});
 return reply(200,{test:true,payment_enabled:false,order_id:d.order_id,status:d.status,subtotal:d.subtotal,shipping:d.shipping,total:d.total,replayed:d.replayed===true,stock_state:d.stock_state,expires_at:d.expires_at});
 }catch{return reply(503,{error:"Registro TEST no disponible. Reintenta sin cambiar el carrito."});}
};}
export default createHandler();
