import { useEffect, useState } from "react";

import {
    getSuppliers
} from "./supplierService";

export default function useSuppliers() {

    const [suppliers, setSuppliers] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    async function loadSuppliers() {

        setLoading(true);

        setError("");
        try { setSuppliers(await getSuppliers()); }
        catch (err) { setError(err.message || "No fue posible cargar proveedores."); }
        finally { setLoading(false); }

    }

    useEffect(() => {

        loadSuppliers();

    }, []);

    return {

        suppliers,

        loading,
        error,

        reload: loadSuppliers

    };

}
