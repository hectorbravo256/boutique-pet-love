import BaseService from "@/admin/shared/services/BaseService";
import ApiClient from "@/admin/shared/api/ApiClient";
import { archiveProduct } from "../../services/archiveProduct.js";

class ProductService extends BaseService {

    constructor() {
        super("products");
    }

    async getWithVariants() {

        const { data, error } = await ApiClient.db

            .from("products")

            .select(`
                *,
                product_variants(*),
                product_images(*)
            `)

            .is("archived_at", null)
            .order("created_at", {
                ascending: false
            });

        if (error) throw error;

        return data || [];

    }

    // 👇 NUEVO MÉTODO
    async getProducts() {

        const { data, error } = await ApiClient.db

            .from("products")

            .select(`
                *,
                product_variants(*),
                product_images(*)
            `)

            .is("archived_at", null)
            .order("sort_order", {
                foreignTable: "product_images",
                ascending: true
            })

            .order("name", {
                ascending: true
            });

        if (error) throw error;

        return data || [];

    }

    async deleteProduct(productId) {
        return archiveProduct(ApiClient.db, productId);
    }

}

export default new ProductService();
