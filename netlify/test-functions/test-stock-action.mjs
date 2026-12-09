// TEST only: no real payment, stock, sales or customer data.
const SITE="f40e0ed1-16cb-4f7d-a228-5c60cd8bf8c8";
const URL="https://gztsfbdtevhcskdztiiu.supabase.co/rest/v1/rpc/simulated_stock_action_test";
const KEY="sb_publishable_ZD7_OVIGDW4jKjvazazm4A_ZU0Gg2vA";
const reply=(status,data)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export function createHandler(fetchRpc=fetch){return async function(req,context){
 if(context?.site?.id!==SITE)return reply(403,{error:"Acceso exclusivo TEST"});
 if(req.method!=="POST")return reply(405,{error:"Método no permitido"});
 try{
 const scope=req.headers.get("X-Test-Guest-Scope")||"";
 if(!/^[0-9a-f]{64}$/.test(scope)||new Set(scope).size<8)return reply(400,{error:"Sesión TEST inválida"});
 const raw=await req.text();if(raw.length>1000)return reply(413,{error:"Solicitud demasiado extensa"});
 const {order_id,action}=JSON.parse(raw);
 if(typeof order_id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(order_id)||!["confirm","cancel","status"].includes(action))return reply(400,{error:"Acción inválida"});
 const r=await fetchRpc(URL,{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({p_scope:scope,p_order:order_id,p_action:action}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)return reply(r.status===404?404:503,{error:"Reserva TEST no disponible"});
 const d=await r.json();
 if(d.test!==true||d.payment_enabled!==false||d.order_id!==order_id||!["reserved","paid_test","cancelled","expired"].includes(d.stock_state))return reply(503,{error:"Respuesta TEST inválida"});
 return reply(200,d);
 }catch{return reply(503,{error:"Acción TEST no disponible, reintenta."});}
};}
export default createHandler();
