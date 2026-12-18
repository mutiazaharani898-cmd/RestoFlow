-- RestoFlow: tabel menu (kategori dan produk).
-- Aman dijalankan berulang kali.

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  category_id uuid references categories(id) on delete set null,
  name text not null,
  description text,
  price integer not null check (price >= 0),
  is_active boolean not null default true,
  created_at timestamptz default now()
);

create index if not exists categories_tenant_idx on categories (tenant_id);
create index if not exists products_tenant_category_idx on products (tenant_id, category_id);

alter table categories enable row level security;
alter table products enable row level security;

create or replace function public.my_manager_tenant_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select tenant_id from memberships
  where user_id = auth.uid() and role in ('owner','manager')
$$;

drop policy if exists "anggota lihat kategori" on categories;
create policy "anggota lihat kategori" on categories
  for select using (tenant_id in (select my_tenant_ids()));

drop policy if exists "manajer kelola kategori" on categories;
create policy "manajer kelola kategori" on categories
  for all using (tenant_id in (select my_manager_tenant_ids()))
  with check (tenant_id in (select my_manager_tenant_ids()));

drop policy if exists "anggota lihat produk" on products;
create policy "anggota lihat produk" on products
  for select using (tenant_id in (select my_tenant_ids()));

drop policy if exists "manajer kelola produk" on products;
create policy "manajer kelola produk" on products
  for all using (tenant_id in (select my_manager_tenant_ids()))
  with check (tenant_id in (select my_manager_tenant_ids()));
