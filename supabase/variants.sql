-- RestoFlow: varian harga per produk (contoh: Panas, Dingin, Small, Large).
-- Aman dijalankan berulang kali.

create table if not exists product_variants (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  name text not null,
  price integer not null check (price >= 0),
  created_at timestamptz default now(),
  unique (product_id, name)
);

create index if not exists product_variants_product_idx
  on product_variants (tenant_id, product_id);

alter table product_variants enable row level security;

drop policy if exists "anggota lihat varian" on product_variants;
create policy "anggota lihat varian" on product_variants
  for select using (tenant_id in (select my_tenant_ids()));

drop policy if exists "manajer kelola varian" on product_variants;
create policy "manajer kelola varian" on product_variants
  for all using (tenant_id in (select my_manager_tenant_ids()))
  with check (tenant_id in (select my_manager_tenant_ids()));

grant select, insert, update, delete on public.product_variants to authenticated;

notify pgrst, 'reload schema';
