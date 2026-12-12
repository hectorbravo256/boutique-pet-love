// Prevent an old or manipulated cart from paying for a withdrawn product.
export async function checkCartAvailability(db, items) {
  const ids = items.map(item => Number(item.id));
  if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) return false;
  const { data, error } = await db.from("product_variants")
    .select("id, product_id, products!inner(active)")
    .in("id", [...new Set(ids)])
    .eq("products.active", true);
  if (error) throw error;
  const variants = new Map((data || []).map(row => [Number(row.id), Number(row.product_id)]));
  return items.every(item => variants.has(Number(item.id)) &&
    variants.get(Number(item.id)) === Number(item.product_id));
}
