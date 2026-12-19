-- RestoFlow: diskon, biaya layanan, dan pajak.
-- Jalankan SETELAH inventory.sql. Aman dijalankan berulang kali.
-- PENTING: file ini memasang versi baru create_order. Jangan menjalankan
-- pos.sql atau inventory.sql lagi sesudahnya, karena akan menimpa versi ini.

alter table tenants add column if not exists tax_percent numeric(5,2) not null default 0;
alter table tenants add column if not exists service_percent numeric(5,2) not null default 0;
do $$ begin
  alter table tenants add constraint tenants_rates_range
    check (tax_percent between 0 and 100 and service_percent between 0 and 100);
exception when duplicate_object then null; end $$;

alter table orders add column if not exists discount integer not null default 0 check (discount >= 0);
alter table orders add column if not exists service integer not null default 0 check (service >= 0);
alter table orders add column if not exists tax integer not null default 0 check (tax >= 0);

-- Tarif hanya boleh diubah lewat fungsi di bawah, bukan langsung ke tabel.
revoke insert, update, delete on public.tenants from authenticated;

-- Pengaturan pajak/layanan: hanya owner/manajer, lewat fungsi.
create or replace function public.update_tenant_settings(
  p_tenant_id uuid, p_tax numeric, p_service numeric
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from memberships
    where user_id = auth.uid() and tenant_id = p_tenant_id and role in ('owner', 'manager')
  ) then
    raise exception 'Hanya owner dan manajer yang dapat mengubah pengaturan';
  end if;
  if p_tax is null or p_service is null or p_tax < 0 or p_tax > 100 or p_service < 0 or p_service > 100 then
    raise exception 'Persentase harus antara 0 dan 100';
  end if;
  update tenants set tax_percent = round(p_tax, 2), service_percent = round(p_service, 2)
  where id = p_tenant_id;
end $$;
revoke execute on function public.update_tenant_settings(uuid, numeric, numeric) from public, anon;
grant execute on function public.update_tenant_settings(uuid, numeric, numeric) to authenticated;

-- Versi lama (6 argumen) dihapus agar tidak ada dua fungsi bernama sama.
drop function if exists public.create_order(uuid, jsonb, text, text, text, integer);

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

  if p_payment_method = 'cash' and coalesce(p_received, 0) < v_total then
    raise exception 'Uang diterima kurang dari total';
  end if;

  update orders
  set subtotal = v_sub, discount = v_disc, service = v_service, tax = v_tax, total = v_total
  where id = v_order;

  insert into payments (tenant_id, order_id, method, amount, received)
  values (
    v_tenant, v_order, p_payment_method, v_total,
    case when p_payment_method = 'cash' then p_received else v_total end
  );

  return jsonb_build_object(
    'id', v_order, 'order_no', v_no, 'total', v_total,
    'subtotal', v_sub, 'discount', v_disc, 'service', v_service, 'tax', v_tax
  );
end $$;

revoke execute on function public.create_order(uuid, jsonb, text, text, text, integer, text, numeric) from public, anon;
grant execute on function public.create_order(uuid, jsonb, text, text, text, integer, text, numeric) to authenticated;

notify pgrst, 'reload schema';
