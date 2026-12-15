import { useState } from "react";
import { Link } from "react-router-dom";

import PageHeader from "../../shared/ui/PageHeader";
import Button from "../../shared/ui/Button";

import SupplierModal from "./SupplierModal";
import useSuppliers from "./useSuppliers";
import DataTable from "../../shared/ui/DataTable";

import { createSupplier, updateSupplier } from "./supplierService";

export default function SuppliersPage() {

    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);

const {

    suppliers,

    loading,
    error,

    reload

} = useSuppliers();

    const columns = [

    {
        key: "name",
        label: "Proveedor"
    },

    {
        key: "contact_name",
        label: "Contacto"
    },

    {
        key: "phone",
        label: "Teléfono"
    },

    {
        key: "email",
        label: "Correo"
    },

    {
        key: "active",
        label: "Estado",

        render: row => (

            row.active

                ? "🟢 Activo"

                : "🔴 Inactivo"

        )

    }

];

async function handleSave(values) {

    if (saving) return;
    setSaving(true);
    try {
        if (editing) await updateSupplier(editing.id, values);
        else await createSupplier(values);

        await reload();

        setOpen(false);

    } catch (error) {

        console.error(error);

        alert(error.code === "23505" ? "Ya existe un proveedor activo con ese nombre." : (error.message || "Error al guardar el proveedor"));

    } finally { setSaving(false); }

}

    return (

        <div className="max-w-[1500px] mx-auto">

            <div className="mb-5">

                <Link
                    to="/admin/inventario"
                    className="text-pink-600 font-semibold hover:underline"
                >
                    ← Volver a Inventario
                </Link>

            </div>

            <PageHeader
                icon="🚚"
                title="Proveedores"
                subtitle="Administración de proveedores."
                actions={
                    <Button onClick={() => { setEditing(null); setOpen(true); }}>
                        Nuevo proveedor
                    </Button>
                }
            />

            {error && <p role="alert" className="text-red-700">{error}</p>}
            <DataTable

    columns={columns}

    data={suppliers}

    loading={loading}
    actions={row => <button type="button" onClick={() => { setEditing(row); setOpen(true); }}>Editar</button>}

    emptyMessage="No existen proveedores."

/>


            <SupplierModal
                open={open}
                onClose={() => setOpen(false)}
                onSave={handleSave}
                initialValues={editing}
                saving={saving}
            />

        </div>

    );

}
