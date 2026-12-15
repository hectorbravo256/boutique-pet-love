import { supabase } from "../../../supabaseClient";

class PurchaseService {
    async getVariants(productId) {
        const { data, error } = await supabase
            .from("product_variants")
            .select("id,product_id,size,price,stock")
            .eq("product_id", productId);
        if (error) throw error;
        return (data || []).sort((a,b) =>
            String(a.size ?? "").localeCompare(String(b.size ?? ""), "es", { numeric: true }));
    }

    async lookupBarcode(code) {
        const { data, error } = await supabase.rpc("bpl_purchase_lookup_code", { p_code: code });
        if (error) throw error;
        return data || [];
    }

    async getVariantSummary(variantId) {
        const { data, error } = await supabase.rpc("bpl_purchase_variant_summary", { p_variant_id: variantId });
        if (error) throw error;
        return data;
    }


    async savePurchase({

        supplier,

        documentType,

        invoiceNumber,

        observations,

        details

    }) {

        const { data, error } =
            await supabase.rpc(
                "guardar_compra_completa",
                {

                    p_supplier: supplier,

                    p_document_type: documentType,

                    p_invoice: invoiceNumber,

                    p_observations: observations,

                    p_items: details

                }
            );

        if (error) throw error;

        return data;

    }

}

export default new PurchaseService();
