-- RestoFlow: pesanan, item pesanan, pembayaran, dan fungsi create_order.
-- Aman dijalankan berulang kali.

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  order_no int not null,
  order_type text not null check (order_type in ('dine_in', 'takeaway')),
  table_label text,
  status text not null default 'pending'
    check (status in ('pending', 'preparing', 'ready', 'completed', 'cancelled')),
  subtotal integer not null default 0 check (subtotal >= 0),
  total integer not null default 0 check (total >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),

  unique (tenant_id, order_no)
);

create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  variant_id uuid references product_variants(id) on delete set null,
  name text not null,
  unit_price integer not null check (unit_price >= 0),
  qty integer not null check (qty > 0),
  line_total integer not null check (line_total >= 0)
);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  method text not null check (method in ('cash', 'qris', 'transfer')),
  amount integer not null check (amount >= 0),
  received integer,
  created_at timestamptz not null default now()
);

create index if not exists orders_tenant_created_idx on orders (tenant_id, created_at desc);
create index if not exists order_items_order_idx on order_items (order_id);
create index if not exists payments_order_idx on payments (order_id);

alter table orders enable row level security;
alter table order_items enable row level security;
alter table payments enable row level security;

drop policy if exists "anggota lihat pesanan" on orders;
create policy "anggota lihat pesanan" on orders
  for select using (tenant_id in (select my_tenant_ids()));

drop policy if exists "anggota ubah status pesanan" on orders;
create policy "anggota ubah status pesanan" on orders
  for update using (tenant_id in (select my_tenant_ids()))
  with check (tenant_id in (select my_tenant_ids()));

drop policy if exists "anggota lihat item pesanan" on order_items;
create policy "anggota lihat item pesanan" on order_items
  for select using (tenant_id in (select my_tenant_ids()));

drop policy if exists "anggota lihat pembayaran" on payments;
create policy "anggota lihat pembayaran" on payments
  for select using (tenant_id in (select my_tenant_ids()));

-- Hak akses: pesanan hanya dibuat lewat create_order; klien hanya boleh membaca,
-- dan hanya boleh mengubah kolom status.
revoke all on public.orders, public.order_items, public.payments from authenticated;
grant select on public.orders, public.order_items, public.payments to authenticated;
grant update (status) on public.orders to authenticated;

-- Versi lama (tanpa p_tenant_id) dihapus agar tidak ada dua fungsi bernama sama.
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

notify pgrst, 'reload schema';
