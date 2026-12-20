-- RestoFlow: Harga modal (HPP) dan laporan laba kotor (laporan tahap 1).
-- Aman dijalankan berulang. Jalankan SETELAH cash.sql.
-- Harga modal dan laporan laba hanya bisa dilihat dan diubah OWNER (manajer, kasir, dapur tidak bisa).
-- Jika sebelumnya sudah dijalankan, menjalankan ulang file ini akan mengunci akses ke owner saja.

-- 1) Harga modal per produk.
create table if not exists public.product_costs (
  product_id uuid primary key references public.products(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cost_price integer not null check (cost_price >= 0 and cost_price <= 1000000000)
);
create index if not exists product_costs_tenant_idx on public.product_costs (tenant_id);

-- Daftar toko di mana pengguna ini berperan OWNER.
create or replace function public.my_owner_tenant_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select tenant_id from memberships
  where user_id = auth.uid() and role = 'owner'
$$;

alter table public.product_costs enable row level security;
drop policy if exists "manajer kelola modal" on public.product_costs;
drop policy if exists "owner kelola modal" on public.product_costs;
create policy "owner kelola modal" on public.product_costs
  for all
  using (tenant_id in (select my_owner_tenant_ids()))
  with check (
    tenant_id in (select my_owner_tenant_ids())
    and exists (select 1 from public.products p where p.id = product_id and p.tenant_id = product_costs.tenant_id)
  );
revoke all on public.product_costs from authenticated, anon;
grant select, insert, update, delete on public.product_costs to authenticated;

-- 2) Salinan modal saat penjualan terjadi, supaya mengubah modal nanti tidak mengubah laporan lama.
--    Tidak ada akses langsung dari klien.
create table if not exists public.order_item_costs (
  order_item_id uuid primary key references public.order_items(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  cost_price integer not null check (cost_price >= 0)
);
alter table public.order_item_costs enable row level security;
revoke all on public.order_item_costs from authenticated, anon;

create or replace function public._snapshot_item_cost() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into order_item_costs (order_item_id, tenant_id, cost_price)
  select new.id, new.tenant_id, pc.cost_price
  from product_costs pc
  where pc.product_id = new.product_id and pc.tenant_id = new.tenant_id
  on conflict do nothing;
  return null;
end $$;
revoke execute on function public._snapshot_item_cost() from public, anon, authenticated;

drop trigger if exists order_items_snapshot_cost on public.order_items;
create trigger order_items_snapshot_cost
  after insert on public.order_items
  for each row execute function public._snapshot_item_cost();

-- 3) Laporan laba kotor. Hanya pesanan yang sudah dibayar dan tidak batal.
--    Penjualan bersih = subtotal setelah diskon (belum termasuk pajak dan biaya layanan).
--    Diskon pesanan dibagi ke tiap item sesuai porsinya.
--    Laba dihitung hanya dari item yang modalnya diketahui; sisanya dilaporkan terpisah.
create or replace function public.profit_report(
  p_tenant_id uuid,
  p_tz text default 'Asia/Jakarta',
  p_days integer default 7
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_days int := least(greatest(coalesce(p_days, 7), 1), 90);
  v_from date := ((now() at time zone p_tz)::date) - (least(greatest(coalesce(p_days, 7), 1), 90) - 1);
  v_result jsonb;
begin
  if not exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.tenant_id = p_tenant_id and m.role = 'owner'
  ) then
    raise exception 'Hanya owner yang dapat melihat laporan laba';
  end if;

  with lines as (
    select
      coalesce(oi.product_id::text, oi.name) as gkey,
      coalesce(p.name, oi.name) as pname,
      oi.order_id,
      oi.qty,
      oi.line_total - coalesce(ord.discount::numeric * oi.line_total / nullif(ord.subtotal, 0), 0) as net,
      c.cost_price
    from order_items oi
    join orders ord on ord.id = oi.order_id
    left join products p on p.id = oi.product_id
    left join order_item_costs c on c.order_item_id = oi.id
    where ord.tenant_id = p_tenant_id
      and ord.status <> 'cancelled'
      and ord.payment_status = 'paid'
      and (ord.created_at at time zone p_tz)::date >= v_from
  ),
  prod as (
    select
      gkey,
      min(pname) as name,
      sum(qty)::int as qty,
      round(sum(net))::int as net_sales,
      round(coalesce(sum(net) filter (where cost_price is not null), 0))::int as costed_net,
      round(coalesce(sum(net) filter (where cost_price is null), 0))::int as uncosted_net,
      coalesce(sum(cost_price::numeric * qty) filter (where cost_price is not null), 0)::int as hpp
    from lines
    group by gkey
  ),
  tot as (
    select
      coalesce(round(sum(net)), 0)::int as net_sales,
      coalesce(round(sum(net) filter (where cost_price is not null)), 0)::int as costed_net,
      coalesce(round(sum(net) filter (where cost_price is null)), 0)::int as uncosted_net,
      coalesce(sum(cost_price::numeric * qty) filter (where cost_price is not null), 0)::int as hpp,
      count(distinct order_id)::int as orders
    from lines
  )
  select jsonb_build_object(
    'days', v_days,
    'net_sales', t.net_sales,
    'costed_net', t.costed_net,
    'uncosted_net', t.uncosted_net,
    'hpp', t.hpp,
    'gross_profit', t.costed_net - t.hpp,
    'orders', t.orders,
    'products', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', x.name, 'qty', x.qty, 'net_sales', x.net_sales, 'costed_net', x.costed_net,
        'uncosted_net', x.uncosted_net, 'hpp', x.hpp, 'profit', x.costed_net - x.hpp
      ) order by (x.costed_net - x.hpp) desc, x.net_sales desc), '[]'::jsonb)
      from (select * from prod order by (costed_net - hpp) desc, net_sales desc limit 50) x
    ),
    'missing_cost', (
      select coalesce(jsonb_agg(m.name order by m.name), '[]'::jsonb)
      from (
        select p.name from products p
        where p.tenant_id = p_tenant_id and p.is_active
          and not exists (select 1 from product_costs pc where pc.product_id = p.id)
        order by p.name limit 20
      ) m
    )
  ) into v_result
  from tot t;

  return v_result;
end $$;

revoke execute on function public.profit_report(uuid, text, integer) from public, anon;
grant execute on function public.profit_report(uuid, text, integer) to authenticated;

notify pgrst, 'reload schema';
