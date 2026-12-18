-- RestoFlow: ringkasan dashboard (penjualan, produk terlaris, jam ramai).
-- Hanya owner dan manager yang boleh memanggilnya. Aman dijalankan berulang kali.
-- Pesanan berstatus "cancelled" tidak dihitung sebagai penjualan.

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
