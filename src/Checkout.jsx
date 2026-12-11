import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import {
  calculatePaketPickup,
  formatPaketDate,
} from "./admin/inventory/paket/paketShippingSchedule";


// Catálogo de regiones y comunas de Chile (16 regiones, 346 comunas).
export const COMUNAS = Object.fromEntries(Object.entries({
  "Región de Arica y Parinacota": "Arica|Camarones|Putre|General Lagos",
  "Región de Tarapacá": "Iquique|Alto Hospicio|Pozo Almonte|Camiña|Colchane|Huara|Pica",
  "Región de Antofagasta": "Antofagasta|Mejillones|Sierra Gorda|Taltal|Calama|Ollagüe|San Pedro de Atacama|Tocopilla|María Elena",
  "Región de Atacama": "Copiapó|Caldera|Tierra Amarilla|Chañaral|Diego de Almagro|Vallenar|Alto del Carmen|Freirina|Huasco",
  "Región de Coquimbo": "La Serena|Coquimbo|Andacollo|La Higuera|Paiguano|Vicuña|Illapel|Canela|Los Vilos|Salamanca|Ovalle|Combarbalá|Monte Patria|Punitaqui|Río Hurtado",
  "Región de Valparaíso": "Valparaíso|Casablanca|Concón|Juan Fernández|Puchuncaví|Quintero|Viña del Mar|Isla de Pascua|Los Andes|Calle Larga|Rinconada|San Esteban|La Ligua|Cabildo|Papudo|Petorca|Zapallar|Quillota|Calera|Hijuelas|La Cruz|Nogales|San Antonio|Algarrobo|Cartagena|El Quisco|El Tabo|Santo Domingo|San Felipe|Catemu|Llaillay|Panquehue|Putaendo|Santa María|Quilpué|Limache|Olmué|Villa Alemana",
  "Región Metropolitana de Santiago": "Santiago|Cerrillos|Cerro Navia|Conchalí|El Bosque|Estación Central|Huechuraba|Independencia|La Cisterna|La Florida|La Granja|La Pintana|La Reina|Las Condes|Lo Barnechea|Lo Espejo|Lo Prado|Macul|Maipú|Ñuñoa|Pedro Aguirre Cerda|Peñalolén|Providencia|Pudahuel|Quilicura|Quinta Normal|Recoleta|Renca|San Joaquín|San Miguel|San Ramón|Vitacura|Puente Alto|Pirque|San José de Maipo|Colina|Lampa|Tiltil|San Bernardo|Buin|Calera de Tango|Paine|Melipilla|Alhué|Curacaví|María Pinto|San Pedro|Talagante|El Monte|Isla de Maipo|Padre Hurtado|Peñaflor",
  "Región del Libertador General Bernardo O'Higgins": "Rancagua|Codegua|Coinco|Coltauco|Doñihue|Graneros|Las Cabras|Machalí|Malloa|Mostazal|Olivar|Peumo|Pichidegua|Quinta de Tilcoco|Rengo|Requínoa|San Vicente|Pichilemu|La Estrella|Litueche|Marchigüe|Navidad|Paredones|San Fernando|Chépica|Chimbarongo|Lolol|Nancagua|Palmilla|Peralillo|Placilla|Pumanque|Santa Cruz",
  "Región del Maule": "Talca|Constitución|Curepto|Empedrado|Maule|Pelarco|Pencahue|Río Claro|San Clemente|San Rafael|Cauquenes|Chanco|Pelluhue|Curicó|Hualañé|Licantén|Molina|Rauco|Romeral|Sagrada Familia|Teno|Vichuquén|Linares|Colbún|Longaví|Parral|Retiro|San Javier|Villa Alegre|Yerbas Buenas",
  "Región de Ñuble": "Chillán|Bulnes|Chillán Viejo|El Carmen|Pemuco|Pinto|Quillón|San Ignacio|Yungay|Quirihue|Cobquecura|Coelemu|Ninhue|Portezuelo|Ránquil|Treguaco|San Carlos|Coihueco|Ñiquén|San Fabián|San Nicolás",
  "Región del Biobío": "Concepción|Coronel|Chiguayante|Florida|Hualqui|Lota|Penco|San Pedro de la Paz|Santa Juana|Talcahuano|Tomé|Hualpén|Lebu|Arauco|Cañete|Contulmo|Curanilahue|Los Álamos|Tirúa|Los Ángeles|Antuco|Cabrero|Laja|Mulchén|Nacimiento|Negrete|Quilaco|Quilleco|San Rosendo|Santa Bárbara|Tucapel|Yumbel|Alto Biobío",
  "Región de La Araucanía": "Temuco|Carahue|Cunco|Curarrehue|Freire|Galvarino|Gorbea|Lautaro|Loncoche|Melipeuco|Nueva Imperial|Padre Las Casas|Perquenco|Pitrufquén|Pucón|Saavedra|Teodoro Schmidt|Toltén|Vilcún|Villarrica|Cholchol|Angol|Collipulli|Curacautín|Ercilla|Lonquimay|Los Sauces|Lumaco|Purén|Renaico|Traiguén|Victoria",
  "Región de Los Ríos": "Valdivia|Corral|Lanco|Los Lagos|Máfil|Mariquina|Paillaco|Panguipulli|La Unión|Futrono|Lago Ranco|Río Bueno",
  "Región de Los Lagos": "Puerto Montt|Calbuco|Cochamó|Fresia|Frutillar|Los Muermos|Llanquihue|Maullín|Puerto Varas|Castro|Ancud|Chonchi|Curaco de Vélez|Dalcahue|Puqueldón|Queilén|Quellón|Quemchi|Quinchao|Osorno|Puerto Octay|Purranque|Puyehue|Río Negro|San Juan de la Costa|San Pablo|Chaitén|Futaleufú|Hualaihué|Palena",
  "Región de Aysén del General Carlos Ibáñez del Campo": "Coyhaique|Lago Verde|Aysén|Cisnes|Guaitecas|Cochrane|O'Higgins|Tortel|Chile Chico|Río Ibáñez",
  "Región de Magallanes y de la Antártica Chilena": "Punta Arenas|Laguna Blanca|Río Verde|San Gregorio|Cabo de Hornos|Antártica|Porvenir|Primavera|Timaukel|Natales|Torres del Paine"
}).map(([region, names]) => [region, names.split("|").sort((a,b) => a.localeCompare(b,"es"))]));

function rutValido(value) {
  const raw = String(value || "").trim().toUpperCase();
  if (!/^(?:\d{1,8}|\d{1,2}(?:\.\d{3}){1,2})-?[\dK]$/.test(raw)) return false;
  const clean = raw.replace(/[.-]/g, "");
  const body = clean.slice(0,-1);
  if (!/^\d{1,8}$/.test(body) || Number(body) === 0) return false;
  let sum = 0, factor = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const dv = 11 - sum % 11;
  return clean.slice(-1) === (dv === 11 ? "0" : dv === 10 ? "K" : String(dv));
}

function formatoRut(value) {
  const raw = String(value || "").trim().toUpperCase();
  if (!rutValido(raw)) return raw;
  const clean = raw.replace(/[.-]/g, "");
  return clean.slice(0,-1).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "-" + clean.slice(-1);
}

function correoValido(value) {
  return /^[^\s@]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(String(value || "").trim());
}

function normalizarTelefono(value) {
  const raw = String(value || "");
  if (!raw.trim()) return "";
  const digits = raw.replace(/\D/g, "");
  const local = raw.trim().startsWith("+56") || (digits.startsWith("56") && digits.length >= 11)
    ? digits.slice(2)
    : digits;
  return "+56" + local.slice(0, 9);
}

export default function Checkout({
  cart,
  total,
  shipping,
  totalFinal,
  formData,
  setFormData,
  handleMercadoPago,
  quoteStatus,
  stockAction,
  openSandbox,
  newTestOrder,
  resetDraft,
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
            .select("id,enabled,timezone,cutoff,pickup_weekdays,preparation_days")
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
  [...safeCart.map(s => [`${s.product_id}-${s.size}`, s.stock]), ...stockDB.map(s => [`${s.product_id}-${s.size}`, s.stock])]
);

const validarFormulario = () => {
  const nuevosErrores = {};

  if (!formData.nombre?.trim()) {
    nuevosErrores.nombre = "Ingresa tu nombre";
  }

  if (!formData.rut?.trim()) {
    nuevosErrores.rut = "Ingresa tu RUT";
  } else if (!rutValido(formData.rut)) {
    nuevosErrores.rut = "RUT inválido. Revisa el dígito verificador";
  }

  if (!formData.direccion?.trim()) {
    nuevosErrores.direccion = "Ingresa tu dirección";
  }

  if (!COMUNAS[formData.region]?.includes(formData.comuna)) {
    nuevosErrores.comuna = "Selecciona una comuna de tu región";
  }

  if (!Object.hasOwn(COMUNAS, formData.region)) {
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

  if (!correoValido(formData.correo)) {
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
  setDiscount(0);
  setCouponError("TEST: validación de cupones pendiente de implementación segura");
};

useEffect(() => {
  let active=true;
  async function cargarStock() {
    const {data,error}=await supabase.from("product_variants").select("product_id,size,stock");
    if(active && !error && Array.isArray(data)) setStockDB(data);
  }
  cargarStock().catch(()=>{});
  return ()=>{active=false;};
}, []);

// Never write the cart from an asynchronous stock lookup.
// The cart owner handles quantities; the server validates stock before reservation.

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

      : `Stock de catálogo (referencia): ${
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
  		placeholder="RUT (12.345.678-5)"
            aria-label="RUT"
            onBlur={() => {
              setFormData(prev => ({ ...prev, rut: formatoRut(prev.rut) }));
              setErrors(prev => ({ ...prev, rut: rutValido(formData.rut) ? "" : "RUT inválido. Revisa el dígito verificador" }));
            }}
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
  		type="email"
            aria-label="Correo electrónico"
            placeholder="Correo electrónico"
            onBlur={() => {
              setFormData(prev => ({ ...prev, correo: prev.correo.trim() }));
              setErrors(prev => ({ ...prev, correo: correoValido(formData.correo) ? "" : "Correo electrónico inválido" }));
            }}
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
  type="tel"
  inputMode="tel"
  autoComplete="tel"
  aria-label="Teléfono celular"
  placeholder="+56 9 1234 5678"
  value={formData.telefono || ""}
  onChange={(e) => {
    const telefono = normalizarTelefono(e.target.value);
    setFormData(prev => ({ ...prev, telefono }));
    setErrors(prev => ({ ...prev, telefono: "" }));
  }}
  onBlur={() => {
    setErrors(prev => ({
      ...prev,
      telefono: /^\+569\d{8}$/.test(formData.telefono || "")
        ? ""
        : "Ingresa un celular válido: +56 9 seguido de 8 dígitos"
    }));
  }}
  className={`w-full p-2 rounded border ${errors.telefono ? "border-red-500 bg-red-50" : "border-gray-300"}`}
/>

{errors.telefono && (
  <p className="text-red-500 text-xs">{errors.telefono}</p>
)}


          <label className="block text-sm font-semibold text-gray-700" htmlFor="checkout-region">Región</label>
          <select id="checkout-region" value={formData.region || ""}
            onChange={(e) => {
              const region = e.target.value;
              setFormData(prev => ({ ...prev, region, comuna: "", empresa_envio: "" }));
              setErrors(prev => ({ ...prev, region: "", comuna: "", empresa_envio: "" }));
            }}
            className={`w-full p-2 rounded border ${errors.region ? "border-red-500 bg-red-50" : "border-gray-300"}`}>
            <option value="">Selecciona Región</option>
            {Object.keys(COMUNAS).map(region => <option key={region} value={region}>{region}</option>)}
          </select>
          {errors.region && <p className="text-red-500 text-xs">{errors.region}</p>}
          <label className="block text-sm font-semibold text-gray-700" htmlFor="checkout-comuna">Comuna</label>
          <select id="checkout-comuna" value={formData.comuna || ""} disabled={!COMUNAS[formData.region]}
            onChange={(e) => {
              setFormData(prev => ({ ...prev, comuna: e.target.value }));
              setErrors(prev => ({ ...prev, comuna: "" }));
            }}
            className={`w-full p-2 rounded border disabled:bg-gray-100 disabled:cursor-not-allowed ${errors.comuna ? "border-red-500 bg-red-50" : "border-gray-300"}`}>
            <option value="">{formData.region ? "Selecciona Comuna" : "Primero selecciona una Región"}</option>
            {(COMUNAS[formData.region] || []).map(comuna => <option key={comuna} value={comuna}>{comuna}</option>)}
          </select>
          {errors.comuna && <p className="text-red-500 text-xs">{errors.comuna}</p>}
          <label className="block text-sm font-semibold text-gray-700" htmlFor="checkout-direccion">Dirección de despacho</label>
          <input
            	id="checkout-direccion"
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

          <textarea
            placeholder="Observación"
            value={formData.observacion || ""}
            className="w-full border p-2 rounded"
            onChange={(e) => setFormData({...formData, observacion: e.target.value})}
          />

        </div>

<div className="mt-4 text-sm text-gray-500 space-y-1">
  <p>🔒 Pago protegido SSL</p>
  {new URLSearchParams(window.location.search).has('mp_test_return') && <p role="status">Retorno de Sandbox TEST: el resultado aún no está verificado. No se ha confirmado ningún pago ni descontado stock por Mercado Pago.</p>}
  <p>🚚 Envíos a todo Chile</p>
</div>

        <button
          onClick={async () => {

  if (!safeCart.length) return;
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
    <span>TEST: validando...</span>
  </div>
) : (
  "🧪 TEST: crear pedido simulado (sin pago)"
)}
        </button>
        {quoteStatus && <div role="status" className="mt-3 p-3 rounded border">{quoteStatus.error ? `TEST: ${quoteStatus.error}` : <><p>TEST: pedido simulado registrado. Pagos y ventas reales deshabilitados.</p><p>Total {quoteStatus.data.total.toLocaleString('es-CL')} CLP</p><p>ID de operación: {quoteStatus.data.operation_id}</p><p>ID de pedido TEST: {quoteStatus.order.order_id}</p><p>Estado de inventario TEST: {({reserved:'Reservado (pendiente de pago)',paid_test:'Pago simulado confirmado — stock consumido',cancelled:'Cancelado — stock liberado',expired:'Vencido — stock liberado'})[quoteStatus.order.stock_state]}</p>{quoteStatus.order.stock_state==='reserved' && <p>Reserva hasta: {new Date(quoteStatus.order.expires_at).toLocaleString('es-CL',{timeZone:'America/Santiago'})}</p>}{quoteStatus.actionError && <p role="alert">{quoteStatus.actionError}</p>}<div className="flex flex-wrap gap-2 mt-3"><button type="button" className="border rounded p-2" onClick={()=>stockAction('status')}>Consultar reserva TEST</button>{['reserved','paid_test'].includes(quoteStatus.order.stock_state)&&<button type="button" className="bg-green-600 text-white rounded p-2" onClick={()=>stockAction('confirm')}>Confirmar pago SIMULADO</button>}{['reserved','cancelled'].includes(quoteStatus.order.stock_state)&&<button type="button" className="border rounded p-2" onClick={()=>stockAction('cancel')}>Cancelar reserva TEST</button>}{['cancelled','expired','paid_test'].includes(quoteStatus.order.stock_state)&&<button type="button" className="border rounded p-2" onClick={newTestOrder}>Nuevo pedido TEST</button>}</div>{quoteStatus.order.stock_state==='reserved' && <div className="mt-3 border rounded p-3"><p>Mercado Pago Sandbox — solo pruebas, sin cargos reales.</p><button type="button" className="border rounded p-2" onClick={openSandbox}>Preparar pago Sandbox TEST</button>{quoteStatus.mpPreference && <p><a className="underline text-blue-700" href={quoteStatus.mpPreference.sandbox_url}>Abrir Mercado Pago Sandbox (solo comprador de prueba)</a></p>}</div>}<p>{quoteStatus.order.replayed ? 'Reintento detectado: resultado guardado sin duplicar.' : 'Primer registro de este pedido.'}</p></>}</div>}
        <button type="button" onClick={resetDraft} className="mt-3 text-sm underline">Borrar datos del checkout</button>
      </div>
    </div>
  );
}
