import { readCart } from "./cartStock.mjs";
import { useEffect, useState, useRef } from "react";
import Checkout, { COMUNAS } from "./Checkout";
import { EMPTY,readDraft,saveDraft,clearDraft,quoteCredentials } from "./testCheckoutSession.mjs";

function CheckoutWrapper() {

  const [cart, setCart] = useState(readCart);

  const [formData,setFormData] = useState(()=>{const d=readDraft(sessionStorage);if(!Object.hasOwn(COMUNAS,d.region)){d.region="";d.comuna="";d.empresa_envio="";}else if(!COMUNAS[d.region].includes(d.comuna))d.comuna="";if(!["starken","bluexpress"].includes(d.empresa_envio))d.empresa_envio="";return d;});
  const inFlight=useRef(false);
  const [quoteStatus,setQuoteStatus]=useState(null);
  useEffect(()=>{if(cart.length)saveDraft(sessionStorage,formData);},[cart.length,formData]);
  const resetDraft=()=>{clearDraft(sessionStorage);setFormData({...EMPTY});setQuoteStatus(null);};

// 🔥 CALCULAR TOTALES (MOVER AQUÍ)
const total = cart.reduce(
  (acc, i) => acc + i.price * (i.qty || 1),
  0
);

const regionesConEnvio = [
  "Región Metropolitana de Santiago",
  "Región de Valparaíso",
  "Región del Libertador General Bernardo O'Higgins",
];

const aplicaEnvio =
  cart.length > 0 && regionesConEnvio.includes(formData.region);

const shipping = aplicaEnvio ? 3500 : 0;

const totalFinal = total + shipping;

const handleMercadoPago = async () => {
  if(inFlight.current||!cart.length)return;
  inFlight.current=true;
  setQuoteStatus(null);
  try {
    const payload={region:formData.region,items:cart.map(item=>({id:Number(item.id),qty:Number(item.qty),price:Number(item.price)})).sort((a,b)=>a.id-b.id)};
    const {scope,key}=quoteCredentials(sessionStorage,payload);
    const response=await fetch("/.netlify/functions/validate-quote",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key,"X-Test-Guest-Scope":scope},body:JSON.stringify(payload)});
    const data=await response.json();
    if(!response.ok||data.test!==true||data.payment_enabled!==false||!data.operation_id)throw new Error(data.error||"Validación no disponible");
    const orderResponse=await fetch("/.netlify/functions/create-test-order",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key,"X-Test-Guest-Scope":scope},body:JSON.stringify(payload)});
    const order=await orderResponse.json();
    if(!orderResponse.ok||order.test!==true||order.payment_enabled!==false||!order.order_id||order.status!=="pending_test_payment")throw new Error(order.error||"Registro TEST no disponible");
    setQuoteStatus({data,order,scope});
  }catch(e){setQuoteStatus({error:e.message||"Validación no disponible"});}
  finally{inFlight.current=false;}
};

const stockAction = async (action) => {
 if(inFlight.current||!quoteStatus?.order)return;
 inFlight.current=true;
 try { const r=await fetch('/.netlify/functions/test-stock-action',{method:'POST',headers:{'Content-Type':'application/json','X-Test-Guest-Scope':quoteStatus.scope},body:JSON.stringify({order_id:quoteStatus.order.order_id,action})}); const d=await r.json(); if(!r.ok||d.test!==true||d.payment_enabled!==false||d.order_id!==quoteStatus.order.order_id)throw new Error(d.error||'Acción TEST no disponible'); setQuoteStatus(prev=>prev?.order?.order_id===d.order_id?{...prev,order:{...prev.order,...d},actionError:d.rejected?'La reserva ya no permite esta acción.':null}:prev); }catch(e){setQuoteStatus(prev=>({...prev,actionError:e.message}));}finally{inFlight.current=false;}
};
const openSandbox=async()=>{
 if(inFlight.current||!quoteStatus?.order||quoteStatus.order.stock_state!=="reserved")return;
 inFlight.current=true;
 try{
 const r=await fetch("/.netlify/functions/create-test-mp-preference",{method:"POST",headers:{"Content-Type":"application/json","X-Test-Guest-Scope":quoteStatus.scope},body:JSON.stringify({order_id:quoteStatus.order.order_id})});
 const d=await r.json();
 if(!r.ok||d.test!==true||d.payment_enabled!==false||d.order_id!==quoteStatus.order.order_id)throw new Error(d.error||"Sandbox no disponible");
 const u=new URL(d.sandbox_url);
 if(u.protocol!=="https:"||u.username||u.password||u.port||!["sandbox.mercadopago.com","sandbox.mercadopago.cl"].includes(u.hostname)||u.searchParams.get("pref_id")!==d.preference_id)throw new Error("Enlace Sandbox inválido");
 setQuoteStatus(prev=>prev?.order?.order_id===d.order_id?{...prev,mpPreference:d,actionError:null}:prev);
 }catch(e){setQuoteStatus(prev=>({...prev,actionError:e.message}));}finally{inFlight.current=false;}
};
const newTestOrder=()=>{if(inFlight.current)return;sessionStorage.removeItem('bpl-test-quote-key-v1');setQuoteStatus(null);};
const increaseQty = (index) => {

  const updated = [...cart];

  const stock =
    updated[index].stock || 0;

  const currentQty =
    updated[index].qty || 1;

  if (currentQty >= stock) {
    alert(
      `Solo quedan ${stock} unidades disponibles`
    );
    return;
  }

  updated[index].qty =
    currentQty + 1;

  setCart(updated);

  localStorage.setItem(
    "cart",
    JSON.stringify(updated)
  );

  window.dispatchEvent(
    new Event("storage")
  );

};

const decreaseQty = (index) => {
  const updated = [...cart];

  if ((updated[index].qty || 1) > 1) {
    updated[index].qty -= 1;
  }

  setCart(updated);
  localStorage.setItem("cart", JSON.stringify(updated));
  window.dispatchEvent(new Event("storage"));
};

const removeItem = (index) => {
  const updated = cart.filter((_, i) => i !== index);

  setCart(updated);
  localStorage.setItem("cart", JSON.stringify(updated));

  // 🔥 sincroniza con layout / carrito flotante
  window.dispatchEvent(new Event("storage"));
};

const formatPrice = (p) =>
  p ? "$" + p.toLocaleString("es-CL") : "";


	useEffect(() => {
  const updateCart = () => {
    const stored = readCart();
    setCart(stored);
  };

  window.addEventListener("storage", updateCart);

  return () => window.removeEventListener("storage", updateCart);
}, []);


return (
  <Checkout
  cart={cart}
  total={total}
  shipping={shipping}
  totalFinal={totalFinal}
  formData={formData}
  setFormData={setFormData}
  handleMercadoPago={handleMercadoPago}
  aplicaEnvio={aplicaEnvio}
  quoteStatus={quoteStatus}
  stockAction={stockAction}
  openSandbox={openSandbox}
  newTestOrder={newTestOrder}
  resetDraft={resetDraft}

  /* 🔥 NUEVO */
  increaseQty={increaseQty}
  decreaseQty={decreaseQty}
  removeItem={removeItem}
  formatPrice={formatPrice}
/>
  );

}

export default CheckoutWrapper;
