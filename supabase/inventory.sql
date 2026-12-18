-- RestoFlow: inventori (bahan baku + resep + stok produk jadi).
-- Jalankan SETELAH pos.sql. Aman dijalankan berulang kali.
-- PENTING: file ini memasang versi baru create_order (yang memotong stok).
-- Jangan menjalankan pos.sql lagi sesudahnya, karena akan menimpa versi ini.

-- 1) Stok produk jadi (kolom di tabel products)
alter table products add column if not exists track_stock boolean not null default false;
alter table products add column if not exists stock integer not null default 0;
alter table products add column if not exists low_stock integer not null default 5;
do $$ begin
  alter table products add constraint products_stock_nonneg check (stock >= 0);
exception when duplicate_object then null; end $$;

-- Stok hanya boleh berubah lewat fungsi (supaya selalu tercatat di riwayat).
revoke insert, update on public.products from authenticated;
grant insert (tenant_id, category_id, name, description, price, is_active, track_stock, low_stock)
  on public.products to authenticated;
grant update (category_id, name, description, price, is_active, track_stock, low_stock)
  on public.products to authenticated;

-- 2) Bahan baku
create table if not exists ingredients (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  unit text not null,
  stock numeric(14,3) not null default 0,
  low_stock numeric(14,3) not null default 0 check (low_stock >= 0),
  created_at timestamptz not null default now(),
  unique (tenant_id, name)
);

-- 3) Resep: satu baris = satu bahan yang dipakai untuk 1 porsi produk
create table if not exists recipe_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  qty numeric(14,3) not null check (qty > 0),
  unique (product_id, ingredient_id)
);

-- 4) Riwayat pergerakan stok
create table if not exists stock_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  ingredient_id uuid references ingredients(id) on delete cascade,
  product_id uuid references products(id) on delete cascade,
  change numeric(14,3) not null,
  reason text not null check (reason in ('sale', 'cancel', 'restock', 'waste', 'adjust')),
  note text,
  order_id uuid references orders(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (num_nonnulls(ingredient_id, product_id) = 1)
);

create index if not exists ingredients_tenant_idx on ingredients (tenant_id);
create index if not exists recipe_items_product_idx on recipe_items (product_id);
create index if not exists stock_movements_tenant_idx on stock_movements (tenant_id, created_at desc);
create index if not exists stock_movements_order_idx on stock_movements (order_id);

-- Resep harus menghubungkan produk dan bahan dari bisnis yang sama.
create or replace function public.recipe_items_check() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from products where id = new.product_id and tenant_id = new.tenant_id)
     or not exists (select 1 from ingredients where id = new.ingredient_id and tenant_id = new.tenant_id) then
    raise exception 'Produk dan bahan harus dari bisnis yang sama';
  end if;
  return new;
end $$;
drop trigger if exists recipe_items_check_trg on recipe_items;
create trigger recipe_items_check_trg before insert or update on recipe_items
  for each row execute function public.recipe_items_check();

alter table ingredients enable row level security;
alter table recipe_items enable row level security;
alter table stock_movements enable row level security;

drop policy if exists "anggota lihat bahan" on ingredients;
create policy "anggota lihat bahan" on ingredients
  for select using (tenant_id in (select my_tenant_ids()));
drop policy if exists "manajer kelola bahan" on ingredients;
create policy "manajer kelola bahan" on ingredients
  for all using (tenant_id in (select my_manager_tenant_ids()))
  with check (tenant_id in (select my_manager_tenant_ids()));

drop policy if exists "anggota lihat resep" on recipe_items;
create policy "anggota lihat resep" on recipe_items
  for select using (tenant_id in (select my_tenant_ids()));
drop policy if exists "manajer kelola resep" on recipe_items;
create policy "manajer kelola resep" on recipe_items
  for all using (tenant_id in (select my_manager_tenant_ids()))
  with check (tenant_id in (select my_manager_tenant_ids()));

drop policy if exists "manajer lihat riwayat stok" on stock_movements;
create policy "manajer lihat riwayat stok" on stock_movements
  for select using (tenant_id in (select my_manager_tenant_ids()));

revoke all on public.ingredients, public.recipe_items, public.stock_movements from authenticated;
grant select on public.ingredients, public.recipe_items, public.stock_movements to authenticated;
grant insert (tenant_id, name, unit, low_stock) on public.ingredients to authenticated;
grant update (name, unit, low_stock) on public.ingredients to authenticated;
grant delete on public.ingredients to authenticated;
grant insert, update, delete on public.recipe_items to authenticated;

-- 5) Ubah stok manual (stok masuk, buang, hitung ulang). Hanya owner/manajer.
create or replace function public.adjust_stock(
  p_tenant_id uuid,
  p_kind text,          -- 'ingredient' atau 'product'
  p_id uuid,
  p_change numeric,     -- positif = tambah, negatif = kurang
  p_reason text,        -- 'restock' | 'waste' | 'adjust'
  p_note text default null
) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_new numeric;
begin
  if not exists (
    select 1 from memberships
    where user_id = auth.uid() and tenant_id = p_tenant_id and role in ('owner', 'manager')
  ) then
    raise exception 'Hanya owner dan manajer yang dapat mengubah stok';
  end if;
  if p_reason not in ('restock', 'waste', 'adjust') then
    raise exception 'Alasan tidak valid';
  end if;
  if p_change is null or p_change = 0 then
    raise exception 'Jumlah tidak boleh nol';
  end if;
  if p_reason = 'restock' and p_change < 0 then raise exception 'Stok masuk harus bernilai positif'; end if;
  if p_reason = 'waste' and p_change > 0 then raise exception 'Stok buang harus bernilai negatif'; end if;

  if p_kind = 'ingredient' then
    select stock into v_new from ingredients
    where id = p_id and tenant_id = p_tenant_id for update;
    if not found then raise exception 'Bahan tidak ditemukan'; end if;
    if p_change < 0 and v_new + p_change < 0 then
      raise exception 'Stok tidak cukup untuk dikurangi';
    end if;
    update ingredients set stock = stock + p_change where id = p_id returning stock into v_new;
    insert into stock_movements (tenant_id, ingredient_id, change, reason, note)
    values (p_tenant_id, p_id, p_change, p_reason, nullif(trim(coalesce(p_note, '')), ''));
  elsif p_kind = 'product' then
    if p_change <> trunc(p_change) then raise exception 'Jumlah produk harus bilangan bulat'; end if;
    update products set stock = stock + p_change::int
    where id = p_id and tenant_id = p_tenant_id and track_stock
    returning stock into v_new;
    if not found then raise exception 'Produk tidak ditemukan atau stoknya tidak dilacak'; end if;
    insert into stock_movements (tenant_id, product_id, change, reason, note)
    values (p_tenant_id, p_id, p_change, p_reason, nullif(trim(coalesce(p_note, '')), ''));
  else
    raise exception 'Jenis stok tidak valid';
  end if;
  return v_new;
exception when check_violation then
  raise exception 'Stok tidak cukup untuk dikurangi';
end $$;

revoke execute on function public.adjust_stock(uuid, text, uuid, numeric, text, text) from public, anon;
grant execute on function public.adjust_stock(uuid, text, uuid, numeric, text, text) to authenticated;

-- 6) create_order versi baru: memotong stok produk jadi dan bahan resep.
drop function if exists public.create_order(jsonb, text, text, text, integer);

create or replace function public.create_order(
  p_tenant_id uuid,
  p_items jsonb,
  p_order_type text,
  p_table_label text,
  p_payment_method text,
  p_received integer
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tenant uuid;
  v_order uuid;
  v_no int;
  v_total int := 0;
  v_qty int;
  v_name text;
  v_price int;
  it jsonb;
  v_prod record;
  v_var record;
  r record;
  v_left int;
begin
  select m.tenant_id into v_tenant
  from memberships m
  where m.user_id = auth.uid()
    and m.tenant_id = p_tenant_id
    and m.role in ('owner', 'manager', 'cashier');

  if v_tenant is null then
    raise exception 'Anda tidak punya izin membuat pesanan';
  end if;
  if p_order_type not in ('dine_in', 'takeaway') then
    raise exception 'Tipe pesanan tidak valid';
  end if;
  if p_payment_method not in ('cash', 'qris', 'transfer') then
    raise exception 'Metode pembayaran tidak valid';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_tenant::text));
  select coalesce(max(o.order_no), 0) + 1 into v_no from orders o where o.tenant_id = v_tenant;

  insert into orders (tenant_id, order_no, order_type, table_label, status, subtotal, total, created_by)
  values (v_tenant, v_no, p_order_type, nullif(trim(coalesce(p_table_label, '')), ''), 'pending', 0, 0, auth.uid())
  returning id into v_order;

  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := (it ->> 'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 99 then
      raise exception 'Jumlah tidak valid';
    end if;

    select * into v_prod from products
    where id = (it ->> 'product_id')::uuid and tenant_id = v_tenant and is_active;
    if not found then
      raise exception 'Produk tidak ditemukan atau tidak aktif';
    end if;

    v_name := v_prod.name;
    v_price := v_prod.price;

    if nullif(it ->> 'variant_id', '') is not null then
      select * into v_var from product_variants
      where id = (it ->> 'variant_id')::uuid and product_id = v_prod.id and tenant_id = v_tenant;
      if not found then
        raise exception 'Varian tidak valid';
      end if;
      v_name := v_prod.name || ' (' || v_var.name || ')';
      v_price := v_var.price;
    elsif exists (select 1 from product_variants pv where pv.product_id = v_prod.id) then
      raise exception 'Pilih varian untuk %', v_prod.name;
    end if;

    insert into order_items (tenant_id, order_id, product_id, variant_id, name, unit_price, qty, line_total)
    values (
      v_tenant, v_order, v_prod.id, nullif(it ->> 'variant_id', '')::uuid,
      v_name, v_price, v_qty, v_price * v_qty
    );
    v_total := v_total + v_price * v_qty;

    -- Stok produk jadi: wajib cukup, kalau tidak pesanan ditolak.
    if v_prod.track_stock then
      update products set stock = stock - v_qty
      where id = v_prod.id and stock >= v_qty
      returning stock into v_left;
      if not found then
        select stock into v_left from products where id = v_prod.id;
        raise exception 'Stok % tidak cukup (sisa %)', v_prod.name, v_left;
      end if;
      insert into stock_movements (tenant_id, product_id, change, reason, order_id)
      values (v_tenant, v_prod.id, -v_qty, 'sale', v_order);
    end if;

    -- Bahan resep: dikurangi otomatis. Boleh menjadi minus agar penjualan tidak terhenti
    -- (stok minus menandakan perlu hitung ulang).
    for r in select ingredient_id, qty from recipe_items where product_id = v_prod.id loop
      update ingredients set stock = stock - r.qty * v_qty where id = r.ingredient_id;
      insert into stock_movements (tenant_id, ingredient_id, change, reason, order_id)
      values (v_tenant, r.ingredient_id, -(r.qty * v_qty), 'sale', v_order);
    end loop;
  end loop;

  if p_payment_method = 'cash' and coalesce(p_received, 0) < v_total then
    raise exception 'Uang diterima kurang dari total';
  end if;

  update orders set subtotal = v_total, total = v_total where id = v_order;

  insert into payments (tenant_id, order_id, method, amount, received)
  values (
    v_tenant, v_order, p_payment_method, v_total,
    case when p_payment_method = 'cash' then p_received else v_total end
  );

  return jsonb_build_object('id', v_order, 'order_no', v_no, 'total', v_total);
end $$;

revoke execute on function public.create_order(uuid, jsonb, text, text, text, integer) from public, anon;
grant execute on function public.create_order(uuid, jsonb, text, text, text, integer) to authenticated;

-- 7) Pesanan dibatalkan -> stok dikembalikan (sekali saja).
create or replace function public.orders_status_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'Pesanan yang sudah dibatalkan tidak bisa dibuka lagi';
  end if;
  return new;
end $$;

create or replace function public.orders_restore_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m record;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    for m in
      select ingredient_id, product_id, change from stock_movements
      where order_id = new.id and reason = 'sale'
    loop
      if m.ingredient_id is not null then
        update ingredients set stock = stock - m.change where id = m.ingredient_id;
      else
        update products set stock = stock - m.change::int where id = m.product_id;
      end if;
      insert into stock_movements (tenant_id, ingredient_id, product_id, change, reason, order_id, note)
      values (new.tenant_id, m.ingredient_id, m.product_id, -m.change, 'cancel', new.id,
              'Pesanan #' || new.order_no || ' dibatalkan');
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists orders_status_guard_trg on orders;
create trigger orders_status_guard_trg before update of status on orders
  for each row execute function public.orders_status_guard();
drop trigger if exists orders_restore_stock_trg on orders;
create trigger orders_restore_stock_trg after update of status on orders
  for each row execute function public.orders_restore_stock();

notify pgrst, 'reload schema';
