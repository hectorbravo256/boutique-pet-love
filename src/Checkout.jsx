import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import {
  calculatePaketPickup,
  formatPaketDate,
} from "./admin/inventory/paket/paketShippingSchedule";


export default function Checkout({
  cart,
  total,
  shipping,
  totalFinal,
  formData,
  setFormData,
  handleMercadoPago,
  aplicaEnvio,

  increaseQty,
  decreaseQty,
  removeItem,
  formatPrice
}) {

const safeCart = Array.isArray(cart) ? cart : [];

const [errors, setErrors] = useState({});
const [coupon, setCoupon] = useState("");
const [discount, setDiscount] = useState(0);
const [couponError, setCouponError] = useState("");
const [stockDB, setStockDB] = useState([]);
const [loading, setLoading] = useState(false);

const [paketSettings, setPaketSettings] = useState(null);
const [paketExceptions, setPaketExceptions] = useState([]);
const [paketLoading, setPaketLoading] = useState(true);
const [paketError, setPaketError] = useState(false);
const [paketNow, setPaketNow] = useState(() => new Date());

useEffect(() => {
  let active = true;

  async function cargarCalendarioPaket() {
    try {
      const [settingsResult, exceptionsResult] =
        await Promise.all([
          supabase
            .from("paket_shipping_settings")
            .select("*")
            .eq("id", 1)
            .single(),
          supabase
            .from("paket_shipping_exceptions")
            .select("date, reason"),
        ]);

      if (settingsResult.error) {
        throw settingsResult.error;
      }

      if (exceptionsResult.error) {
        throw exceptionsResult.error;
      }

      if (!active) return;

      setPaketSettings(settingsResult.data);
      setPaketExceptions(exceptionsResult.data || []);
      setPaketError(false);
    } catch (error) {
      console.error("Error calendario PAKET:", error);

      if (active) {
        setPaketError(true);
      }
    } finally {
      if (active) {
        setPaketLoading(false);
      }
    }
  }

  cargarCalendarioPaket();

// Actualizar el contador cada segundo.
const interval = setInterval(() => {
  setPaketNow(new Date());
}, 1000);

  return () => {
    active = false;
    clearInterval(interval);
  };
}, []);

let paketPickup = null;

if (aplicaEnvio && paketSettings && !paketError) {
  try {
    paketPickup = calculatePaketPickup({
      purchasedAt: paketNow,
      settings: paketSettings,
      exceptions: paketExceptions,
    });
  } catch (error) {
    console.error("Error calculando retiro PAKET:", error);
  }
}


  // ⏱️ Contador regresivo de despacho PAKET.
  // Solo se muestra cuando el corte cambia
  // realmente la fecha programada de despacho.

  let paketCountdown = null;

  if (
    aplicaEnvio &&
    paketSettings?.enabled &&
    paketPickup?.enabled &&
    paketPickup.pickupDate &&
    !paketError
  ) {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "America/Santiago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).formatToParts(paketNow);

      const getPart = (type) =>
        parts.find((p) => p.type === type)?.value;

      const date = [
        getPart("year"),
        getPart("month"),
        getPart("day"),
      ].join("-");

      const hour = Number(getPart("hour"));
      const minute = Number(getPart("minute"));
      const second = Number(getPart("second"));

      const currentSeconds =
        hour * 3600 + minute * 60 + second;

      const [cutoffHour, cutoffMinute] =
        paketSettings.cutoff.split(":").map(Number);

      const cutoffSeconds =
        cutoffHour * 3600 + cutoffMinute * 60;

      const weekday =
        ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

      const blockedToday = paketExceptions.some(
        (item) => item.date === date
      );

      const pickupWeekdays =
        paketSettings.pickup_weekdays || [];

      const activeWeekday =
        pickupWeekdays.includes(weekday);

      // La regla del corte afecta:
      // lunes a jueves habilitados, y domingo.
      const cutoffApplies =
        (weekday >= 1 &&
          weekday <= 4 &&
          activeWeekday &&
          !blockedToday) ||
        weekday === 7;

      if (
        cutoffApplies &&
        currentSeconds < cutoffSeconds
      ) {
        // Comprobar que al llegar al corte
        // realmente cambie el día de despacho.
        const afterCutoffPickup = calculatePaketPickup({
          purchaseLocal: {
            date,
            time: paketSettings.cutoff,
          },
          settings: paketSettings,
          exceptions: paketExceptions,
        });

        if (
          afterCutoffPickup.pickupDate !==
          paketPickup.pickupDate
        ) {
          const remaining =
            cutoffSeconds - currentSeconds;

          const hours = Math.floor(remaining / 3600);
          const minutes = Math.floor(
            (remaining % 3600) / 60
          );
          const seconds = remaining % 60;

          const pad = (n) =>
            String(n).padStart(2, "0");

          paketCountdown = {
            time: [
              pad(hours),
              pad(minutes),
              pad(seconds),
            ].join(":"),
            cutoff: paketSettings.cutoff,
          };
        }
      }
    } catch (error) {
      console.error(
        "Error calculando contador PAKET:",
        error
      );
    }
  }


const discountPercent =
  discount <= 1
    ? discount * 100
    : discount;

const mensajeEnvio = formData.region
  ? aplicaEnvio
    ? "Envío $3.500 por PAKET"
    : formData.empresa_envio
      ? `Envío por pagar — ${
          formData.empresa_envio === "starken"
            ? "STARKEN"
            : "Blue Express"
        }`
      : "Selecciona una empresa de envío"
  : "Selecciona tu región";

	const subtotal = safeCart.reduce((acc, item) => {
  return acc + item.price * item.qty;
}, 0);

	// 💰 AHORRO TOTAL
const ahorroTotal = safeCart.reduce((acc, item) => {

  if (item.discount > 0) {
    return acc + (
      (item.originalPrice - item.price) * item.qty
    );
  }

  return acc;

}, 0);

// 🔥 SOLO APLICA CUPÓN A PRODUCTOS SIN DESCUENTO
const subtotalSinOferta = safeCart.reduce((acc, item) => {
  if (item.discount > 0) return acc; // ❌ excluir productos en oferta
  return acc + item.price * item.qty;
}, 0);

const discountAmount = subtotalSinOferta * discount;

const totalConDescuento =
  subtotal - discountAmount + (aplicaEnvio ? shipping : 0);

	// 💰 AHORRO TOTAL REAL
const ahorroCupon = discountAmount;

const ahorroCompleto =
  ahorroTotal + ahorroCupon;

	const stockMap = Object.fromEntries(
  stockDB.map(s => [`${s.product_id}-${s.size}`, s.stock])
);

const validarFormulario = () => {
  const nuevosErrores = {};

  if (!formData.nombre?.trim()) {
    nuevosErrores.nombre = "Ingresa tu nombre";
  }

  if (!formData.rut?.trim()) {
    nuevosErrores.rut = "Ingresa tu RUT";
  }

  if (!formData.direccion?.trim()) {
    nuevosErrores.direccion = "Ingresa tu dirección";
  }

  if (!formData.comuna?.trim()) {
    nuevosErrores.comuna = "Ingresa tu comuna";
  }

  if (!formData.region) {
    nuevosErrores.region = "Selecciona una región";
  }
const regionesConEnvio = [
  "Región Metropolitana de Santiago",
  "Región de Valparaíso",
  "Región del Libertador General Bernardo O'Higgins",
];

const requiereEmpresaEnvio =
  formData.region &&
  !regionesConEnvio.includes(formData.region);

if (requiereEmpresaEnvio && !formData.empresa_envio) {
  nuevosErrores.empresa_envio =
    "Selecciona una empresa de envío";
}

  if (!formData.correo?.includes("@")) {
    nuevosErrores.correo = "Correo inválido";
  }

const telefonoRegex = /^\+569\d{8}$/;

if (!telefonoRegex.test(formData.telefono || "")) {
  nuevosErrores.telefono = "Debe ser +56 9 XXXXXXXX";
}
  setErrors(nuevosErrores);
  return Object.keys(nuevosErrores).length === 0;
};

const applyCoupon = async () => {
  const code = coupon.trim().toUpperCase();

  if (!code) {
    setCouponError("Ingresa un código");
    return;
  }

  const { data, error } = await supabase
    .from("coupons")
    .select("*")
    .eq("code", code)
    .eq("active", true)
    .maybeSingle();

  if (error || !data) {
    setDiscount(0);
    setCouponError("❌ Código inválido");
    return;
  }

  // 🔥 VALIDAR EXPIRACIÓN
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    setDiscount(0);
    setCouponError("⏳ Cupón expirado");
    return;
  }
  if (data.max_uses && data.used_count >= data.max_uses) {
  setDiscount(0);
  setCouponError("⚠️ Cupón agotado");
  return;
}

  setDiscount(data.discount);
  setCouponError("");
  localStorage.setItem("couponUsed", data.code);
};

	useEffect(() => {
  const cargarStock = async () => {
const { data: stockDB } =
  await supabase
    .from("product_variants")
    .select(`
      product_id,
      size,
      stock,
      products!inner(active)
    `)
    .eq("products.active", true);

    setStockDB(stockDB || []);
  };

  cargarStock();
}, []);

	useEffect(() => {
  const updatedCart = safeCart.map(item => {
const stock =
  stockMap[
    `${item.product_id}-${item.size}`
  ] || 0;

    if (item.qty > stock) {
      return { ...item, qty: stock };
    }

    return item;
  });

  localStorage.setItem("cart", JSON.stringify(updatedCart));
}, [stockDB, cart]);

	useEffect(() => {
  if (!window.gtag || !safeCart.length) return;

  window.gtag("event", "begin_checkout", {
    currency: "CLP",
    value: totalConDescuento,
    items: safeCart.map(item => ({
      item_id: item.product_id,
      item_name: item.name,
      item_variant: item.size,
      price: item.price,
      quantity: item.qty
    }))
  });
}, []);

  return (
    <div className="min-h-screen bg-gray-50 p-6 grid md:grid-cols-2 gap-8">

    
      {/* 🧾 RESUMEN */}
<div
  className="bg-white p-4 md:p-5 rounded-2xl shadow"
style={{
  position: typeof window !== "undefined" &&
window.innerWidth >= 768
  ? "sticky"
  : "relative",
  top: 20,
  alignSelf: "start"
}}
>
        <h2 className="text-xl font-bold mb-4">Resumen del pedido</h2>

{safeCart.map((item, i) => (
  <div key={i} className="checkout-item">

    {/* 🖼 IMAGEN */}
    <img
  	src={item.image || "/placeholder.png"}
  	className="checkout-img"
	/>

{/* 📦 INFO */}
<div className="checkout-info">

  <p className="checkout-name">
    {item.name}
  </p>

  <p className="checkout-size">
    {item.size}
  </p>

  <p className="text-xs text-gray-500">

    {(stockMap[
      `${item.product_id}-${item.size}`
    ] || 0) === 0

      ? "❌ Sin stock"

      : `Stock disponible: ${
          stockMap[
            `${item.product_id}-${item.size}`
          ]
        }`}

  </p>

  {/* 🔢 CANTIDAD */}
  <div className="checkout-qty">

    <button
      onClick={() => decreaseQty(i)}
    >
      −
    </button>

    <span>
      {item.qty || 1}
    </span>

    <button

      onClick={() => {

        const stock =
          stockMap[
            `${item.product_id}-${item.size}`
          ] || 0;

        if ((item.qty || 1) >= stock) {

          window.dispatchEvent(
            new CustomEvent("toast", {
              detail:
                "⚠️ No puedes agregar más del stock disponible"
            })
          );

          return;

        }

        increaseQty(i);

      }}

      disabled={

        (stockMap[
          `${item.product_id}-${item.size}`
        ] || 0) === 0

        ||

        (item.qty || 1) >=
        (stockMap[
          `${item.product_id}-${item.size}`
        ] || 0)

      }

    >
      +
    </button>

  </div>

</div>

    {/* 💰 PRECIO + ELIMINAR */}
    <div className="checkout-actions">

  {/* 💰 PRECIO ORIGINAL */}
  {item.discount > 0 && (
    <p
      style={{
        textDecoration: "line-through",
        color: "#999",
        fontSize: 12
      }}
    >
      {formatPrice(item.originalPrice * (item.qty || 1))}
    </p>
  )}

  {/* 💸 PRECIO FINAL */}
  <p className="checkout-price" style={{ color: "#ec4899", fontWeight: "bold" }}>
    {formatPrice(item.price * (item.qty || 1))}
  </p>

  {/* 🔥 PORCENTAJE */}
  {item.discount > 0 && (
    <p style={{ fontSize: 11, color: "#ec4899", fontWeight: "bold" }}>
      -{item.discount}%
    </p>
  )}

  <button
    onClick={() => removeItem(i)}
    className="checkout-remove"
  >
    Eliminar
  </button>

</div>

  </div>
))}

<div className="bg-gray-50 rounded-xl p-4 mt-4 space-y-2">

  <div className="flex justify-between text-sm">
    <span>Subtotal</span>
    <span>{formatPrice(subtotal)}</span>
  </div>

{/* 💰 AHORRO TOTAL */}
{ahorroCompleto > 0 && (
  <div
    style={{
      display: "flex",
      justifyContent: "space-between",
      marginTop: 8,
      color: "#16a34a",
      fontWeight: "bold"
    }}
  >
    <span>Total ahorrado</span>

    <span>
      -{formatPrice(ahorroCompleto)}
    </span>
  </div>
)}

  <div className="flex justify-between text-sm">
    <span>Envío</span>
    <span className={aplicaEnvio ? "text-green-600 font-semibold" : "text-orange-500 font-semibold"}>
      {aplicaEnvio
        ? formatPrice(shipping)
        : "Por pagar"}
    </span>
  </div>

  {/* 👇 MENSAJE CLAVE */}
 <p className={`text-xs font-medium ${aplicaEnvio ? "text-green-600" : "text-orange-500"}`}>
  {mensajeEnvio}
</p>

	
{/* 📦 FECHA ESTIMADA DE RETIRO PAKET */}
{aplicaEnvio && (
  <div className="mt-3 rounded-xl border border-pink-200 bg-pink-50 p-4">
    <div className="flex items-center gap-2 mb-2">
      <span className="text-xl">📦</span>

      <h3 className="font-bold text-slate-900 text-sm">
        Despacho programado
      </h3>
    </div>

    {paketLoading ? (
      <p className="text-sm text-slate-500">
        Consultando calendario de despachos...
      </p>
    ) : paketError ? (
      <p className="text-sm text-slate-600">
        No fue posible consultar la fecha de despacho.
      </p>
    ) : paketPickup?.enabled && paketPickup.pickupDate ? (
      <>
        <p className="text-lg font-black text-pink-700 capitalize">
          {formatPaketDate(paketPickup.pickupDate)}
        </p>

        <p className="text-xs text-slate-600 mt-2">
          Tu pedido será entregado a PAKET para su despacho en la fecha indicada.
        </p>

		  

{paketCountdown && (
  <div className="mt-3 rounded-lg border border-pink-200 bg-white px-3 py-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span aria-hidden="true">⏱️</span>
        <p className="text-xs font-semibold text-slate-700">
          Tiempo para mantener este despacho
        </p>
      </div>

      <span
        className="text-xl font-black text-pink-600 tabular-nums"
        role="timer"
        aria-label={`Tiempo restante: ${paketCountdown.time}`}
      >
        {paketCountdown.time}
      </span>
    </div>

    <p className="mt-1 text-xs text-slate-500">
      Compra antes de las {paketCountdown.cutoff} hrs.
      para mantener la fecha indicada.
    </p>
  </div>
)}


      </>
    ) : paketSettings?.enabled === false ? (
      <p className="text-sm text-amber-700">
        El servicio de despacho PAKET está
        temporalmente deshabilitado.
      </p>
    ) : (
      <p className="text-sm text-slate-600">
        Fecha de despacho no disponible.
      </p>
    )}
  </div>
)}


	{/* 🎟 CUPÓN */}
<div className="mt-3">
  <p className="text-sm font-semibold">Código de descuento</p>

  <div className="flex gap-2 mt-1">
    <input
      value={coupon}
      onChange={(e) => setCoupon(e.target.value)}
      placeholder="Ingresa tu código"
      className="flex-1 border rounded px-2 py-1 text-sm"
    />

    <button
      onClick={applyCoupon}
      className="bg-pink-500 text-white px-3 rounded text-sm"
    >
      Aplicar
    </button>
  </div>

  {couponError && (
    <p className="text-red-500 text-xs mt-1">{couponError}</p>
  )}

  {coupon && (() => {

  const productosSinOferta = cart.filter(
    item => item.discount <= 0
  );

  const aplicaCupon = productosSinOferta.length > 0;

  return (
    <p
      style={{
        color: aplicaCupon ? "#16a34a" : "#f97316",
        fontSize: 14,
        fontWeight: "bold"
      }}
    >
      {aplicaCupon
        ? `✅ Descuento aplicado (${discountPercent}%)`
        : "⚠️ El cupón no aplica a productos en oferta"}
		
    </p>
  );

})()}
</div>

	{safeCart.some(i => i.discount > 0) && (
  <p
    style={{
      fontSize: 12,
      color: "#666",
      marginTop: 4
    }}
  >
    * Productos en oferta no combinan descuentos
  </p>
)}
	

	{discount > 0 && (
  <div className="flex justify-between text-green-600 text-sm">
    <span>Descuento</span>
    <span>-{formatPrice(discountAmount)}</span>
  </div>
)}
	
  <div className="border-t pt-2 flex justify-between font-bold text-lg">
    <span>Total</span>
    <span>{formatPrice(totalConDescuento)}</span>
  </div>

</div>
        
      </div>

      {/* 📋 FORMULARIO */}
      <div className="bg-white p-6 rounded-2xl shadow max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-bold mb-4">Datos de envío</h2>

        <div className="space-y-3">

          <input
  		placeholder="Nombre y Apellidos"
  		value={formData.nombre || ""}
  		onChange={(e) =>
    		setFormData({ ...formData, nombre: e.target.value })
  		}
  		className={`w-full p-2 rounded border ${errors.nombre ? "border-red-500 bg-red-50" : "border-gray-300"}`}
		/>

		{errors.nombre && (
  		<p className="text-red-500 text-xs">{errors.nombre}</p>
		)}

          <input
  		placeholder="RUT"
  		value={formData.rut || ""}
  		onChange={(e) =>
    		setFormData({ ...formData, rut: e.target.value })
  		}
  		className={`w-full p-2 rounded border ${errors.rut ? "border-red-500 bg-red-50" : "border-gray-300"}`}
		/>

		{errors.rut && (
  		<p className="text-red-500 text-xs">{errors.rut}</p>
		)}

          <input
            	placeholder="Dirección exacta (calle, número, casa/depto)"
  		value={formData.direccion || ""}
  		onChange={(e) =>
    		setFormData({ ...formData, direccion: e.target.value })
  		}
  		className={`w-full p-2 rounded border ${errors.direccion ? "border-red-500 bg-red-50" : "border-gray-300"}`}
		/>

		{errors.direccion && (
  		<p className="text-red-500 text-xs">{errors.direccion}</p>
		)}


          <input
		placeholder="Comuna"
  		value={formData.comuna || ""}
  		onChange={(e) =>
    		setFormData({ ...formData, comuna: e.target.value })
  		}
  		className={`w-full p-2 rounded border ${errors.comuna ? "border-red-500 bg-red-50" : "border-gray-300"}`}
		/>

		{errors.comuna && (
  		<p className="text-red-500 text-xs">{errors.comuna}</p>
		)}


          <select
           	value={formData.region || ""}
onChange={(e) =>
  setFormData({
    ...formData,
    region: e.target.value,
    empresa_envio: ""
  })
}
  		className={`w-full p-2 rounded border ${errors.region ? "border-red-500 bg-red-50" : "border-gray-300"}`}
		>
        <option value="">Selecciona Región</option>
        <option>Región de Arica y Parinacota</option>
  	    <option>Región de Tarapacá</option>
  		<option>Región de Antofagasta</option>
  		<option>Región de Atacama</option>
  		<option>Región de Coquimbo</option>
  		<option>Región de Valparaíso</option>
  		<option>Región Metropolitana de Santiago</option>
  		<option>Región del Libertador General Bernardo O'Higgins</option>
  		<option>Región del Maule</option>
  		<option>Región de Ñuble</option>
  		<option>Región del Biobío</option>
  		<option>Región de La Araucanía</option>
  		<option>Región de Los Ríos</option>
  		<option>Región de Los Lagos</option>
  		<option>Región de Aysén del General Carlos Ibáñez del Campo</option>
	
          </select>

{errors.region && (
  <p className="text-red-500 text-xs">
    {errors.region}
  </p>
)}
	{/* 🚚 EMPRESA DE ENVÍO POR PAGAR */}
{formData.region &&
  ![
    "Región Metropolitana de Santiago",
    "Región de Valparaíso",
    "Región del Libertador General Bernardo O'Higgins",
  ].includes(formData.region) && (
    <div className="mt-2">

      <label className="block text-sm font-semibold text-gray-700 mb-1">
        Empresa de envío
      </label>

      <select
        value={formData.empresa_envio || ""}
        onChange={(e) =>
          setFormData({
            ...formData,
            empresa_envio: e.target.value,
          })
        }
        className={`w-full p-2 rounded border ${
          errors.empresa_envio
            ? "border-red-500 bg-red-50"
            : "border-gray-300"
        }`}
      >
        <option value="">
          Selecciona empresa de envío
        </option>

        <option value="starken">
          STARKEN
        </option>

        <option value="bluexpress">
          Blue Express
        </option>
      </select>

      <p className="text-xs text-gray-500 mt-1">
        El envío será pagado por el destinatario.
      </p>

      {errors.empresa_envio && (
        <p className="text-red-500 text-xs mt-1">
          {errors.empresa_envio}
        </p>
      )}

    </div>
)}

	   <input
  		placeholder="Correo electrónico"
  		value={formData.correo || ""}
  		onChange={(e) =>
    		setFormData({ ...formData, correo: e.target.value })
  		}
  		className={`w-full p-2 rounded border ${
    		errors.correo ? "border-red-500 bg-red-50" : "border-gray-300"
  		}`}
		/>

		{errors.correo && (
  		<p className="text-red-500 text-xs">{errors.correo}</p>
		)}

	<input
  placeholder="+56 9 1234 5678"
  value={formData.telefono || ""}
  onChange={(e) => {
    let value = e.target.value;

    // Quitar todo lo que no sea número o +
    value = value.replace(/[^\d+]/g, "");

    // Si no empieza con +56 → lo agregamos
    if (!value.startsWith("+56")) {
      value = "+56" + value.replace("+", "").replace(/^56/, "");
    }

    setFormData({
      ...formData,
      telefono: value
    });
  }}
  className={`w-full p-2 rounded border ${
    errors.telefono ? "border-red-500 bg-red-50" : "border-gray-300"
  }`}
/>

{errors.telefono && (
  <p className="text-red-500 text-xs">{errors.telefono}</p>
)}

          <textarea
            placeholder="Observación"
            className="w-full border p-2 rounded"
            onChange={(e) => setFormData({...formData, observacion: e.target.value})}
          />

        </div>

<div className="mt-4 text-sm text-gray-500 space-y-1">
  <p>🔒 Pago protegido SSL</p>
  <p>🚚 Envíos a todo Chile</p>
</div>

        <button
          onClick={async () => {

  // 🔥 VALIDAR STOCK REAL
  for (const item of cart) {

const stock =
  stockMap[
    `${item.product_id}-${item.size}`
  ];

if (stock === undefined) {
  continue;
}

    if (item.qty > stock) {

      alert(
        `⚠️ No hay stock suficiente para ${item.name}`
      );

      return;
    }
  }

  // ✅ VALIDAR FORMULARIO
  if (validarFormulario()) {

    try {

      setLoading(true);

      await handleMercadoPago();

    } finally {

      setLoading(false);

    }
  }
}}
			className="btn-pagar transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
            disabled={loading}
        >
          {loading ? (
  <div className="flex items-center justify-center gap-2">
    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
    <span>Procesando...</span>
  </div>
) : (
  "💳 Pagar con MercadoPago"
)}
        </button>
      </div>
    </div>
  );
}
