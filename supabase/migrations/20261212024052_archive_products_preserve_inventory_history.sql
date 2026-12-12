-- Removing a catalog item must preserve historical foreign-key references.
alter table public.products add column archived_at timestamptz;
alter table public.products add constraint products_archived_inactive check (archived_at is null or active is false);
comment on column public.products.archived_at is 'Fecha de retiro permanente del catálogo; conserva las referencias históricas de inventario, ventas y conteos.';
