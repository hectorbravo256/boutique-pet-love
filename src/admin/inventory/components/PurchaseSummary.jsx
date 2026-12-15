export default function PurchaseSummary({
    details,
    documentType,
    savePurchase,
    saving = false,
    resetPurchase
}) {

    //---------------------------------------
    // RESUMEN DE PRODUCTOS
    //---------------------------------------

    const totalProducts = details.length;

    const productosSinCosto = details.filter(item =>
    !Number.isFinite(Number(item.unit_cost)) ||
    Number(item.unit_cost) <= 0
    );

    const compraConCostosPendientes =
        productosSinCosto.length > 0;

    const totalUnits = details.reduce(
        (acc, item) => acc + Number(item.quantity),
        0
    );

    const subtotal = details.reduce(
        (acc, item) =>
            acc +
            Number(item.quantity) *
            Number(item.unit_cost),
        0
    );

    //---------------------------------------
    // DETERMINAR SI CORRESPONDE IVA
    //---------------------------------------

    const normalizedDocumentType = String(documentType || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[_-]+/g, " ");

    const isTaxableInvoice =
        normalizedDocumentType === "factura afecta";

    //---------------------------------------
    // CALCULO IVA
    //---------------------------------------

    const iva = isTaxableInvoice
        ? Math.round(subtotal * 0.19)
        : 0;

    const total = subtotal + iva;

    //---------------------------------------
    // FORMATO MONEDA
    //---------------------------------------

    function money(value) {
        return "$" + Number(value).toLocaleString("es-CL");
    }

    //---------------------------------------
    // RENDER
    //---------------------------------------

    function handleResetPurchase() {

    const hasData =
        details.length > 0;

    const confirmed = hasData
        ? window.confirm(
            "¿Estás seguro de que deseas limpiar toda la compra? Se eliminarán los productos y los datos ingresados."
        )
        : true;

    if (!confirmed) {
        return;
    }

    resetPurchase();
}

return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

            {/* ENCABEZADO */}

            <div className="mb-6">
                <h2 className="text-2xl font-black text-slate-900">
                    Resumen de la compra
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                    Revisa los valores antes de registrar la compra.
                </p>
            </div>

            {/* RESUMEN */}

            <div className="space-y-4">

                <Row
                    label="Productos"
                    value={totalProducts}
                />

                <Row
                    label="Unidades"
                    value={totalUnits}
                />

                <Row
                    label="Subtotal"
                    value={money(subtotal)}
                />

                <Row
                    label={
                        isTaxableInvoice
                            ? "IVA (19%)"
                            : "IVA (0%)"
                    }
                    value={money(iva)}
                />

                <div className="my-5 border-t border-slate-200" />

                {/* TOTAL */}

                <div
                    className="
                        flex
                        flex-col
                        gap-2
                        sm:flex-row
                        sm:items-center
                        sm:justify-between
                        rounded-2xl
                        bg-pink-50
                        border
                        border-pink-100
                        px-5
                        py-4
                    "
                >

                    <span className="text-lg font-black text-slate-900">
                        TOTAL
                    </span>

                    <span className="text-3xl font-black text-pink-600">
                        {money(total)}
                    </span>

                    </div>

                    <div className="mt-5 space-y-3">


{compraConCostosPendientes && (
    <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 px-4 py-3"
    >
        <p className="text-sm font-bold text-red-700">
            ⚠️ Hay {productosSinCosto.length} producto(s)
            con costo pendiente.
        </p>

        <p className="mt-1 text-xs text-red-600">
            Completa todos los costos unitarios para
            poder registrar esta compra.
        </p>
    </div>
)}

<button
    type="button"
    onClick={savePurchase}
    disabled={saving || compraConCostosPendientes || !details.length}
    className={`
        w-full rounded-xl px-5 py-3.5
        text-base font-bold text-white transition
        ${
            compraConCostosPendientes
                ? "cursor-not-allowed bg-slate-300"
                : "bg-pink-500 hover:bg-pink-600"
        }
    `}
>
    {saving ? "Registrando compra..." : compraConCostosPendientes
        ? `Faltan ${productosSinCosto.length} costo(s)`
        : "Registrar compra"}
</button>


                        <button
                            type="button"
                            onClick={handleResetPurchase}
                            disabled={saving}
                            className="
                                mt-3
                                w-full
                                rounded-xl
                                border
                                border-slate-300
                                bg-white
                                px-5
                                py-3
                                text-base
                                font-medium
                                text-slate-600
                                transition
                                hover:bg-slate-50
                                hover:text-slate-800
                            "
                        >
                            Limpiar formulario
                        </button>

                </div>

            </div>

        </div>
    );
}

function Row({
    label,
    value
}) {

    return (
        <div className="flex items-center justify-between gap-4">

            <span className="text-sm font-medium text-slate-500">
                {label}
            </span>

            <span className="font-bold text-slate-900">
                {value}
            </span>

        </div>
    );
}
