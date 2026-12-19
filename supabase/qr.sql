-- RestoFlow: pesan lewat QR di meja (tahap A: pelanggan memesan, bayar di kasir).
-- Jalankan SETELAH charges.sql dan staff.sql. Aman dijalankan berulang kali.
-- PENTING: file ini memasang versi baru create_order dan dashboard_summary.
-- Jangan menjalankan pos.sql, inventory.sql, charges.sql atau dashboard.sql lagi sesudahnya.

-- 1) Kolom baru
alter table tenants add column if not exists qr_enabled boolean not null default false;
alter table tenants add column if not exists public_code text not null
  default substr(md5(random()::text || clock_timestamp()::text), 1, 10);
create unique index if not exists tenants_public_code_idx on tenants (public_code);

alter table orders add column if not exists source text not null default 'pos';
alter table orders add column if not exists payment_status text not null default 'paid';
alter table orders add column if not exists customer_name text;
do $$ begin
  alter table orders add constraint orders_source_chk check (source in ('pos', 'qr'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table orders add constraint orders_payment_status_chk check (payment_status in ('paid', 'unpaid'));
exception when duplicate_object then null; end $$;

-- 2) Inti pembuatan pesanan (dipakai kasir dan pelanggan). Tidak bisa dipanggil langsung dari klien.
create or replace function public._build_order(
  p_tenant_id uuid,
  p_items jsonb,
  p_order_type text,
  p_table_label text,
  p_discount_type text,
  p_discount_value numeric,
  p_source text,
  p_created_by uuid,
  p_customer_name text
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
  v_sub int;
  v_disc int := 0;
  v_service int := 0;
  v_tax int := 0;
  v_taxp numeric;
  v_svcp numeric;
begin
  v_tenant := p_tenant_id;
  if p_order_type not in ('dine_in', 'takeaway') then
    raise exception 'Tipe pesanan tidak valid';
  end if;
  if coalesce(p_discount_type, 'none') not in ('none', 'percent', 'amount') then
    raise exception 'Jenis diskon tidak valid';
  end if;
  if coalesce(p_discount_value, 0) < 0 then
    raise exception 'Diskon tidak boleh negatif';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_tenant::text));
  select coalesce(max(o.order_no), 0) + 1 into v_no from orders o where o.tenant_id = v_tenant;

  insert into orders (tenant_id, order_no, order_type, table_label, status, subtotal, total,
                      created_by, source, payment_status, customer_name)
  values (v_tenant, v_no, p_order_type, nullif(trim(coalesce(p_table_label, '')), ''), 'pending', 0, 0,
          p_created_by, p_source, case when p_source = 'qr' then 'unpaid' else 'paid' end,
          nullif(trim(coalesce(p_customer_name, '')), ''))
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

  v_sub := v_total;

  -- Diskon dulu, lalu biaya layanan, lalu pajak (pajak dihitung dari subtotal setelah diskon + layanan).
  if p_discount_type = 'percent' then
    if p_discount_value > 100 then raise exception 'Diskon persen maksimal 100'; end if;
    v_disc := round(v_sub * p_discount_value / 100)::int;
  elsif p_discount_type = 'amount' then
    v_disc := round(p_discount_value)::int;
    if v_disc > v_sub then raise exception 'Diskon melebihi subtotal'; end if;
  end if;

  select t.tax_percent, t.service_percent into v_taxp, v_svcp from tenants t where t.id = v_tenant;
  v_service := round((v_sub - v_disc) * v_svcp / 100)::int;
  v_tax := round((v_sub - v_disc + v_service) * v_taxp / 100)::int;
  v_total := v_sub - v_disc + v_service + v_tax;

  update orders
  set subtotal = v_sub, discount = v_disc, service = v_service, tax = v_tax, total = v_total
  where id = v_order;

  return jsonb_build_object(
    'id', v_order, 'order_no', v_no, 'total', v_total,
    'subtotal', v_sub, 'discount', v_disc, 'service', v_service, 'tax', v_tax
  );
end $$;


revoke execute on function public._build_order(uuid, jsonb, text, text, text, numeric, text, uuid, text) from public, anon, authenticated;

-- 3) create_order untuk kasir: sama seperti sebelumnya, kini memakai inti di atas.
create or replace function public.create_order(
  p_tenant_id uuid,
  p_items jsonb,
  p_order_type text,
  p_table_label text,
  p_payment_method text,
  p_received integer,
  p_discount_type text default 'none',
  p_discount_value numeric default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_res jsonb;
begin
  if not exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.tenant_id = p_tenant_id
      and m.role in ('owner', 'manager', 'cashier')
  ) then
    raise exception 'Anda tidak punya izin membuat pesanan';
  end if;
  if p_payment_method not in ('cash', 'qris', 'transfer') then
    raise exception 'Metode pembayaran tidak valid';
  end if;

  v_res := public._build_order(p_tenant_id, p_items, p_order_type, p_table_label,
                               p_discount_type, p_discount_value, 'pos', auth.uid(), null);

  if p_payment_method = 'cash' and coalesce(p_received, 0) < (v_res ->> 'total')::int then
    raise exception 'Uang diterima kurang dari total';
  end if;

  insert into payments (tenant_id, order_id, method, amount, received)
  values (
    p_tenant_id, (v_res ->> 'id')::uuid, p_payment_method, (v_res ->> 'total')::int,
    case when p_payment_method = 'cash' then p_received else (v_res ->> 'total')::int end
  );
  return v_res;
end $$;

revoke execute on function public.create_order(uuid, jsonb, text, text, text, integer, text, numeric) from public, anon;
grant execute on function public.create_order(uuid, jsonb, text, text, text, integer, text, numeric) to authenticated;

-- 4) Menu publik untuk pelanggan (tanpa login). Hanya jika fitur QR diaktifkan.
create or replace function public.public_menu(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t record;
begin
  select * into t from tenants where public_code = p_code and qr_enabled;
  if not found then
    raise exception 'Menu tidak tersedia';
  end if;
  return jsonb_build_object(
    'name', t.name,
    'tax_percent', t.tax_percent,
    'service_percent', t.service_percent,
    'categories', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort_order, c.name), '[]'::jsonb)
      from categories c where c.tenant_id = t.id
    ),
    'products', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'category_id', p.category_id, 'name', p.name, 'description', p.description,
        'price', p.price,
        'sold_out', (p.track_stock and p.stock <= 0),
        'variants', (
          select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'price', v.price) order by v.name), '[]'::jsonb)
          from product_variants v where v.product_id = p.id
        )
      ) order by p.name), '[]'::jsonb)
      from products p where p.tenant_id = t.id and p.is_active
    )
  );
end $$;

-- 5) Pelanggan membuat pesanan (belum dibayar; dibayar di kasir).
create or replace function public.create_public_order(
  p_code text,
  p_items jsonb,
  p_order_type text,
  p_table_label text,
  p_customer_name text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t record;
  v_table text := nullif(trim(coalesce(p_table_label, '')), '');
begin
  select * into t from tenants where public_code = p_code and qr_enabled;
  if not found then
    raise exception 'Pemesanan lewat QR sedang tidak tersedia';
  end if;
  if p_order_type not in ('dine_in', 'takeaway') then
    raise exception 'Tipe pesanan tidak valid';
  end if;
  if p_order_type = 'dine_in' and v_table is null then
    raise exception 'Isi nomor meja';
  end if;
  if length(coalesce(v_table, '')) > 20 or length(coalesce(p_customer_name, '')) > 40 then
    raise exception 'Nomor meja atau nama terlalu panjang';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception 'Terlalu banyak jenis item dalam satu pesanan';
  end if;

  -- Pembatas sederhana agar tidak dibanjiri pesanan palsu
  if (select count(*) from orders o
      where o.tenant_id = t.id and o.source = 'qr' and o.payment_status = 'unpaid' and o.status = 'pending') >= 40 then
    raise exception 'Antrean pesanan sedang penuh, silakan pesan langsung ke kasir';
  end if;
  if v_table is not null and (select count(*) from orders o
      where o.tenant_id = t.id and o.source = 'qr' and o.table_label = v_table
        and o.created_at > now() - interval '2 minutes') >= 3 then
    raise exception 'Terlalu banyak pesanan dari meja ini, tunggu sebentar';
  end if;

  return public._build_order(t.id, p_items, p_order_type, v_table, 'none', 0, 'qr', null, p_customer_name);
end $$;

-- 6) Pelanggan memantau pesanannya (id pesanan hanya diketahui pembuatnya).
create or replace function public.public_order_status(p_code text, p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r record;
begin
  select o.order_no, o.status, o.payment_status, o.total into r
  from orders o join tenants t on t.id = o.tenant_id
  where o.id = p_order_id and t.public_code = p_code and o.source = 'qr';
  if not found then
    raise exception 'Pesanan tidak ditemukan';
  end if;
  return jsonb_build_object('order_no', r.order_no, 'status', r.status,
                            'payment_status', r.payment_status, 'total', r.total);
end $$;

revoke execute on function public.public_menu(text) from public;
revoke execute on function public.create_public_order(text, jsonb, text, text, text) from public;
revoke execute on function public.public_order_status(text, uuid) from public;
grant execute on function public.public_menu(text) to anon, authenticated;
grant execute on function public.create_public_order(text, jsonb, text, text, text) to anon, authenticated;
grant execute on function public.public_order_status(text, uuid) to anon, authenticated;

-- 7) Kasir menerima pembayaran pesanan QR.
create or replace function public.pay_order(p_order_id uuid, p_method text, p_received integer)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o record;
begin
  select * into o from orders where id = p_order_id for update;
  if not found or not exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.tenant_id = o.tenant_id
      and m.role in ('owner', 'manager', 'cashier')
  ) then
    raise exception 'Pesanan tidak ditemukan atau Anda tidak punya izin';
  end if;
  if o.payment_status = 'paid' then raise exception 'Pesanan ini sudah dibayar'; end if;
  if o.status = 'cancelled' then raise exception 'Pesanan sudah dibatalkan'; end if;
  if p_method not in ('cash', 'qris', 'transfer') then raise exception 'Metode pembayaran tidak valid'; end if;
  if p_method = 'cash' and coalesce(p_received, 0) < o.total then
    raise exception 'Uang diterima kurang dari total';
  end if;

  insert into payments (tenant_id, order_id, method, amount, received)
  values (o.tenant_id, o.id, p_method, o.total, case when p_method = 'cash' then p_received else o.total end);
  update orders set payment_status = 'paid' where id = o.id;

  return jsonb_build_object('order_no', o.order_no, 'total', o.total,
                            'change', case when p_method = 'cash' then p_received - o.total else 0 end);
end $$;

revoke execute on function public.pay_order(uuid, text, integer) from public, anon;
grant execute on function public.pay_order(uuid, text, integer) to authenticated;

-- 8) Owner/manajer mengaktifkan atau mematikan pesan lewat QR.
create or replace function public.set_qr_enabled(p_tenant_id uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.tenant_id = p_tenant_id and m.role in ('owner', 'manager')
  ) then
    raise exception 'Hanya owner dan manajer yang dapat mengubah pengaturan';
  end if;
  update tenants set qr_enabled = coalesce(p_enabled, false) where id = p_tenant_id;
end $$;
revoke execute on function public.set_qr_enabled(uuid, boolean) from public, anon;
grant execute on function public.set_qr_enabled(uuid, boolean) to authenticated;

-- 9) Laporan: hanya pesanan yang sudah dibayar dihitung sebagai penjualan.
create or replace function public.dashboard_summary(
  p_tenant_id uuid,
  p_tz text default 'Asia/Jakarta',
  p_days integer default 7
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_days int := least(greatest(coalesce(p_days, 7), 1), 90);
  v_today date := (now() at time zone p_tz)::date;
  v_from date;
  v_result jsonb;
begin
  if not exists (
    select 1 from memberships m
    where m.user_id = auth.uid()
      and m.tenant_id = p_tenant_id
      and m.role in ('owner', 'manager')
  ) then
    raise exception 'Hanya owner dan manajer yang dapat melihat laporan';
  end if;

  v_from := v_today - (v_days - 1);

  with o as (
    select ord.id, ord.total, (ord.created_at at time zone p_tz) as local_ts
    from orders ord
    where ord.tenant_id = p_tenant_id
      and ord.status <> 'cancelled'
      and ord.payment_status = 'paid'
      and (ord.created_at at time zone p_tz)::date >= v_from
  ),
  days as (
    select gs::date as day from generate_series(v_from, v_today, interval '1 day') gs
  ),
  daily as (
    select d.day, coalesce(sum(o.total), 0)::int as sales, count(o.id)::int as n
    from days d left join o on o.local_ts::date = d.day
    group by d.day
  ),
  hours as (
    select h, count(o.id)::int as n
    from generate_series(0, 23) h
    left join o on extract(hour from o.local_ts)::int = h
    group by h
  ),
  best as (
    select oi.name, sum(oi.qty)::int as qty, sum(oi.line_total)::int as revenue
    from order_items oi join o on o.id = oi.order_id
    group by oi.name
    order by sum(oi.qty) desc, sum(oi.line_total) desc
    limit 5
  )
  select jsonb_build_object(
    'today_sales', coalesce((select sales from daily where day = v_today), 0),
    'today_orders', coalesce((select n from daily where day = v_today), 0),
    'active_orders', (
      select count(*)::int from orders ord
      where ord.tenant_id = p_tenant_id and ord.status in ('pending', 'preparing', 'ready')
    ),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object('day', day, 'sales', sales, 'orders', n) order by day), '[]'::jsonb)
      from daily
    ),
    'hourly', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'orders', n) order by h), '[]'::jsonb)
      from hours
    ),
    'top_products', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'revenue', revenue) order by qty desc, revenue desc), '[]'::jsonb)
      from best
    )
  ) into v_result;

  return v_result;
end $$;

revoke execute on function public.dashboard_summary(uuid, text, integer) from public, anon;
grant execute on function public.dashboard_summary(uuid, text, integer) to authenticated;

notify pgrst, 'reload schema';

notify pgrst, 'reload schema';
