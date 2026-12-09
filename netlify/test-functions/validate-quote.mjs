// TEST ONLY — read-only quote. No payment, email or database writes.
const TEST_SITE = "f40e0ed1-16cb-4f7d-a228-5c60cd8bf8c8";
const TEST_URL = "https://gztsfbdtevhcskdztiiu.supabase.co";
const TEST_PUBLIC_KEY = "sb_publishable_ZD7_OVIGDW4jKjvazazm4A_ZU0Gg2vA";
const REGIONS = ["Región de Arica y Parinacota","Región de Tarapacá","Región de Antofagasta","Región de Atacama","Región de Coquimbo","Región de Valparaíso","Región Metropolitana de Santiago","Región del Libertador General Bernardo O'Higgins","Región del Maule","Región de Ñuble","Región del Biobío","Región de La Araucanía","Región de Los Ríos","Región de Los Lagos","Región de Aysén del General Carlos Ibáñez del Campo","Región de Magallanes y de la Antártica Chilena"];
const PAKET = ["Región Metropolitana de Santiago","Región de Valparaíso","Región del Libertador General Bernardo O'Higgins"];
const reply = (status, data) => Response.json(data, {status, headers: {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export default async function handler(req, context) {
  if (context?.site?.id !== TEST_SITE || !context?.user?.id) return reply(403,{error:"Acceso exclusivo TEST"});
  if (req.method !== "POST") return reply(405,{error:"Método no permitido"});
  try {
    const raw = await req.text();
    if (raw.length > 16000) return reply(413,{error:"Solicitud demasiado extensa"});
    let body;
    try { body = JSON.parse(raw); } catch { return reply(400,{error:"JSON inválido"}); }
    if (!Array.isArray(body?.items) || !body.items.length || body.items.length > 50 || !REGIONS.includes(body.region)) return reply(400,{error:"Carrito o región inválidos"});
    const ids = new Set();
    for (const item of body.items) {
      if (!Number.isSafeInteger(item?.id) || item.id <= 0 || !Number.isSafeInteger(item.qty) || item.qty <= 0 || item.qty > 1000 || !Number.isSafeInteger(item.price) || item.price <= 0 || ids.has(item.id)) return reply(400,{error:"Variante, cantidad, precio o duplicado inválido"});
      ids.add(item.id);
    }
    const url = new URL(TEST_URL + "/rest/v1/product_variants");
    url.searchParams.set("select","id,product_id,size,price,stock,products!inner(id,name,active,discount_active,discount_percent,discount_start,discount_end)");
    url.searchParams.set("id","in.("+[...ids].join(",")+")");
    const result = await fetch(url,{headers:{apikey:TEST_PUBLIC_KEY},signal:AbortSignal.timeout(8000)});
    if (!result.ok) return reply(503,{error:"No se pudo consultar catálogo TEST"});
    const rows = await result.json();
    const byId = new Map(rows.map(row=>[Number(row.id),row]));
    const now = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santiago",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date()).replace(" ","T");
    const items = [];
    for (const item of body.items) {
      const row=byId.get(item.id), p=row?.products;
      if (!p?.active) return reply(409,{error:"Producto no disponible"});
      if (Number(row.stock)<item.qty || !Number.isSafeInteger(Number(row.stock))) return reply(409,{error:"Stock insuficiente",variant_id:item.id});
      const base=Number(row.price), pct=Number(p.discount_percent);
      if (!Number.isSafeInteger(base)||base<=0) return reply(409,{error:"Precio de catálogo inválido"});
      const start=p.discount_start?.replace(" ","T").slice(0,19), end=p.discount_end?.replace(" ","T").slice(0,19);
      const discount=p.discount_active && pct>0 && pct<100 && (!start||now>=start) && (!end||now<=end)?pct:0;
      const price=Math.round(base*(1-discount/100));
      if (price!==item.price) return reply(409,{error:"El precio cambió o fue alterado. Actualiza el carrito.",variant_id:item.id});
      items.push({id:item.id,product_id:row.product_id,name:p.name,size:row.size,qty:item.qty,price,discount});
    }
    const subtotal=items.reduce((sum,item)=>sum+item.price*item.qty,0);
    const shipping=PAKET.includes(body.region)?3500:0;
    if (!Number.isSafeInteger(subtotal+shipping)) return reply(400,{error:"Total inválido"});
    return reply(200,{test:true,items,subtotal,shipping,total:subtotal+shipping,payment_enabled:false});
  } catch { return reply(503,{error:"Validación TEST no disponible"}); }
}
