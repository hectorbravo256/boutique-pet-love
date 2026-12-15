import { useEffect, useRef, useState } from "react";
import PurchaseService from "../services/purchaseService";
import InventoryService from "@/admin/shared/services/InventoryService";
import { getActiveSuppliers } from "../suppliers/supplierService";

export default function usePurchase() {

    //----------------------------------------
    // Datos generales
    //----------------------------------------

    const [supplier, setSupplier] = useState("");
    const [suppliers, setSuppliers] = useState([]);
    const [variantSummary, setVariantSummary] = useState(null);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);
    const variantRequest = useRef(0);
    const summaryRequest = useRef(0);
    const [loadError, setLoadError] = useState("");

    const [documentType, setDocumentType] =
        useState("factura_afecta");

    const [invoiceNumber, setInvoiceNumber] =
        useState("");

    const [observations, setObservations] =
        useState("");

    //----------------------------------------
    // Productos
    //----------------------------------------

    const [products, setProducts] = useState([]);

    const [variants, setVariants] = useState([]);

    //----------------------------------------
    // Producto seleccionado
    //----------------------------------------

    const [detail, setDetail] = useState({

        product_id: "",

        variant_id: "",

        quantity: 1,

        unit_cost: 0

    });

    //----------------------------------------
    // Detalle compra
    //----------------------------------------

    const [details, setDetails] = useState([]);

    //----------------------------------------
    // Carga inicial
    //----------------------------------------

    useEffect(() => {

        Promise.all([loadProducts(), loadSuppliers()]).catch(error => {
            setLoadError(error.message || "No fue posible cargar datos de compra.");
        });

    }, []);

    //----------------------------------------
    // Cargar productos
    //----------------------------------------

    async function loadProducts() {

        const data =
            await InventoryService.getActiveProducts();

        setProducts(data);

    }

    //----------------------------------------
    // Cargar tallas
    //----------------------------------------

    async function loadVariants(productId) {
        const request = ++variantRequest.current;
        ++summaryRequest.current;
        setVariants([]);
        setVariantSummary(null);
        try {
            const data = await PurchaseService.getVariants(productId);
            if (request === variantRequest.current) { setVariants(data); setLoadError(""); }
        } catch (error) {
            if (request === variantRequest.current) setLoadError(error.message || "No fue posible cargar tallas.");
        }
    }

    //----------------------------------------
    // Agregar producto
    //----------------------------------------

    function addProduct() {

        //----------------------------------------
        // Producto
        //----------------------------------------

        if (savingRef.current) return false;
        if (!detail.product_id) {

            alert("Selecciona un producto.");

            return false;

        }

        //----------------------------------------
        // Talla
        //----------------------------------------

        if (!detail.variant_id) {

            alert("Selecciona una talla.");

            return false;

        }

        //----------------------------------------
        // Cantidad
        //----------------------------------------

        if (
            !Number.isInteger(Number(detail.quantity)) ||
            Number(detail.quantity) <= 0
        ) {

            alert("La cantidad debe ser mayor a 0.");

            return false;

        }

        //----------------------------------------
        // Costo
        //----------------------------------------

        if (
            !Number.isFinite(Number(detail.unit_cost)) ||
            Number(detail.unit_cost) <= 0
        ) {

            alert(
                "El costo unitario debe ser mayor a $0."
            );

            return false;

        }

        //----------------------------------------

        const product =
            products.find(
                p => p.id == detail.product_id
            );

        const variant =
            variants.find(
                v => v.id == detail.variant_id
            );

        //----------------------------------------
        // Seguridad
        //----------------------------------------

        if (!product) {

            alert(
                "No se encontró el producto seleccionado."
            );

            return false;

        }

        if (!variant) {

            alert(
                "No se encontró la talla seleccionada."
            );

            return false;

        }

        //----------------------------------------
        // Subtotal
        //----------------------------------------

        const subtotal =
            Number(detail.quantity) *
            Number(detail.unit_cost);

        //----------------------------------------
        // Nuevo producto
        //----------------------------------------

        const newItem = {

            product_id: product.id,

            product_name: product.name,

            variant_id: variant.id,

            size: variant.size,

            quantity: Number(detail.quantity),

            unit_cost: Number(detail.unit_cost),

            subtotal,

            image:
                product.product_images?.[0]?.url ||
                "/placeholder.png"

        };

        //----------------------------------------
        // Evitar duplicados
        //----------------------------------------

        const existe = details.find(

            item =>
                item.variant_id ===
                newItem.variant_id

        );

        if (existe) {

            alert(
                "Esta talla ya fue agregada."
            );

            return false;

        }

        //----------------------------------------

        setDetails(prev => [

            ...prev,

            newItem

        ]);

        //----------------------------------------
        // Limpiar formulario
        //----------------------------------------

        setDetail({

            product_id: "",

            variant_id: "",

            quantity: 1,

            unit_cost: 0

        });

        setVariants([]);
        return true;

    }

    //----------------------------------------
    // Validaciones antes de guardar
    //----------------------------------------

    function validatePurchase() {

        //----------------------------------------
        // Proveedor
        //----------------------------------------

        if (!supplier) {

            alert(
                "Selecciona un proveedor antes de guardar la compra."
            );

            return false;

        }

        //----------------------------------------
        // Tipo de documento
        //----------------------------------------

        const validDocumentTypes = [
            "factura_afecta",
            "factura_exenta",
            "boleta",
            "otro"
        ];

        if (
            !documentType ||
            !validDocumentTypes.includes(documentType)
        ) {

            alert(
                "Selecciona un tipo de documento válido."
            );

            return false;

        }

        //----------------------------------------
        // Número de documento
        //----------------------------------------

        if (!String(invoiceNumber).trim()) {

            alert(
                "Ingresa el número de documento."
            );

            return false;

        }

        //----------------------------------------
        // Productos
        //----------------------------------------

        if (!details.length) {

            alert(
                "Debes agregar al menos un producto a la compra."
            );

            return false;

        }

        //----------------------------------------
        // Validar cada línea
        //----------------------------------------

        for (let i = 0; i < details.length; i++) {

            const item = details[i];

            const lineNumber = i + 1;

            //------------------------------------
            // Producto
            //------------------------------------

            if (!item.product_id) {

                alert(
                    `El producto de la línea ${lineNumber} no es válido.`
                );

                return false;

            }

            //------------------------------------
            // Talla / variante
            //------------------------------------

            if (!item.variant_id) {

                alert(
                    `La talla del producto de la línea ${lineNumber} no es válida.`
                );

                return false;

            }

            //------------------------------------
            // Cantidad
            //------------------------------------

            if (
                !Number.isInteger(Number(item.quantity)) ||
                Number(item.quantity) <= 0
            ) {

                alert(
                    `La cantidad del producto de la línea ${lineNumber} debe ser mayor a 0.`
                );

                return false;

            }

            //------------------------------------
            // Costo unitario
            //------------------------------------

            if (
                !Number.isFinite(Number(item.unit_cost)) ||
                Number(item.unit_cost) <= 0
            ) {

                alert(
                    `El costo unitario del producto de la línea ${lineNumber} debe ser mayor a $0.`
                );

                return false;

            }

        }

        //----------------------------------------
        // Todo correcto
        //----------------------------------------

        return true;

    }

    //----------------------------------------
    // Guardar compra
    //----------------------------------------

    async function savePurchase() {
        if (savingRef.current || !validatePurchase()) return;
        savingRef.current = true;
        setSaving(true);
        try {
            await PurchaseService.savePurchase({ supplier, documentType, invoiceNumber, observations, details });
            resetPurchase(true);
            window.dispatchEvent(new CustomEvent("purchase:created"));
            alert("Compra registrada correctamente");
        } catch (error) {
            alert(error.code === "23505"
                ? "Este documento ya fue registrado para el proveedor. No se incrementó el stock."
                : error.message || "No fue posible registrar la compra.");
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    }

    //----------------------------------------
    // Cargar proveedores
    //----------------------------------------

    async function loadSuppliers() {

        const data =
            await getActiveSuppliers();

        setSuppliers(data);

    }

    //----------------------------------------
    // Resumen de variante
    //----------------------------------------

    async function loadVariantSummary(variantId) {
        const request = ++summaryRequest.current;
        setVariantSummary(null);
        if (!variantId) return;
        try {
            const data = await PurchaseService.getVariantSummary(variantId);
            if (request !== summaryRequest.current) return;
            setVariantSummary(data);
            setDetail(prev => String(prev.variant_id) === String(variantId)
                ? { ...prev, unit_cost: Number(prev.unit_cost) > 0 ? prev.unit_cost : Number(data?.last_cost || 0) }
                : prev);
            setLoadError("");
        } catch (error) {
            if (request === summaryRequest.current) setLoadError(error.message || "No fue posible consultar el costo.");
        }
    }

//----------------------------------------
// Limpiar formulario de compra
//----------------------------------------

function resetPurchase(force = false) {
    if (savingRef.current && !force) return;
    ++variantRequest.current;
    ++summaryRequest.current;

    setSupplier("");

    setDocumentType("factura_afecta");

    setInvoiceNumber("");

    setObservations("");

    setDetails([]);

    setVariants([]);

    setVariantSummary(null);

    setDetail({
        product_id: "",
        variant_id: "",
        quantity: 1,
        unit_cost: 0
    });

}

    //----------------------------------------
    // RETURN
    //----------------------------------------

    return {

        supplier,
        suppliers,
        setSupplier,

        documentType,
        setDocumentType,

        invoiceNumber,
        setInvoiceNumber,

        observations,
        setObservations,

        products,

        variants,

        detail,
        setDetail,

        details,
        setDetails,

        loadVariants,

        addProduct,

        variantSummary,

        loadVariantSummary,

        savePurchase,
        saving,
        loadError,

        resetPurchase

    };

}
