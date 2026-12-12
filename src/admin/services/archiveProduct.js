// Preserve inventory, sales and count history when removing a product.
export async function archiveProduct(db, productId) {
  const { data, error } = await db
    .from("products")
    .update({ active: false, archived_at: new Date().toISOString() })
    .eq("id", productId)
    .is("archived_at", null)
    .select("id, active, archived_at")
    .maybeSingle();

  if (error) throw error;
  if (!data || data.active !== false || !data.archived_at) {
    throw new Error("No se pudo confirmar el retiro del producto. Actualiza el listado e inténtalo nuevamente.");
  }
  return data;
}
