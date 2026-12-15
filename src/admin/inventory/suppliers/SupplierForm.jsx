import { useState } from "react";

export default function SupplierForm({
    initialValues,
    onSubmit,
    onCancel,
    saving
}) {

    const [form, setForm] = useState(
        initialValues ? Object.fromEntries(["name","rut","contact_name","phone","email","active"].map(key => [key, initialValues[key] ?? (key === "active" ? true : "")])) : {

            name: "",

            rut: "",

            contact_name: "",

            phone: "",

            email: "",

            address: "",

            city: "",

            region: "",

            notes: ""

        }
    );

    function handleChange(e) {

        setForm({

            ...form,

            [e.target.name]: e.target.value

        });

    }

    function handleSubmit(e) {

        e.preventDefault();

        if (!saving) onSubmit({ ...form, name: form.name.trim() });

    }

    return (

        <form
            onSubmit={handleSubmit}
            className="space-y-4"
        >

            <input
                name="name"
                placeholder="Proveedor"
                value={form.name}
                onChange={handleChange}
                required
            />

            <input
                name="rut"
                placeholder="RUT"
                value={form.rut}
                onChange={handleChange}
            />

            <input
                name="contact_name"
                placeholder="Contacto"
                value={form.contact_name}
                onChange={handleChange}
            />

            <input
                name="phone"
                placeholder="Teléfono"
                value={form.phone}
                onChange={handleChange}
            />

            <input
                name="email"
                placeholder="Correo"
                value={form.email}
                onChange={handleChange}
            />

            <label className="block"><input type="checkbox" checked={form.active ?? true} onChange={e => setForm(prev => ({ ...prev, active: e.target.checked }))} /> Activo</label>
            <button type="button" onClick={onCancel} disabled={saving}>Cancelar</button>
            <button type="submit" disabled={saving}>

                {saving ? "Guardando..." : "Guardar"}

            </button>

        </form>

    );

}
