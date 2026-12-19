-- RestoFlow: Shift kasir (tahap 1) — buka shift dengan modal awal, tutup shift dengan hitung uang laci.
-- Aman dijalankan berulang. Jalankan SETELAH qr.sql.

create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  opened_by uuid not null references auth.users(id),
  opened_at timestamptz not null default now(),
  opening_cash integer not null check (opening_cash >= 0),
  closed_by uuid references auth.users(id),
  closed_at timestamptz,
  -- Angka dibekukan saat shift ditutup:
  cash_sales integer,
  qris_sales integer,
  transfer_sales integer,
  order_count integer,
  expected_cash integer,
  counted_cash integer check (counted_cash is null or counted_cash >= 0),
  difference integer,
  note text check (note is null or char_length(note) <= 200)
);

-- Satu toko hanya boleh punya satu shift yang sedang terbuka.
create unique index if not exists shifts_one_open_idx on public.shifts (tenant_id) where closed_at is null;
create index if not exists shifts_tenant_opened_idx on public.shifts (tenant_id, opened_at desc);

alter table public.shifts enable row level security;
-- Tidak ada akses langsung dari klien: semua lewat fungsi di bawah.
revoke all on public.shifts from authenticated, anon;

-- Hitung penjualan sejak waktu tertentu (pesanan batal dianggap dikembalikan, jadi tidak dihitung).
create or replace function public._shift_totals(p_tenant_id uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cash',     coalesce(sum(p.amount) filter (where p.method = 'cash'), 0)::int,
    'qris',     coalesce(sum(p.amount) filter (where p.method = 'qris'), 0)::int,
    'transfer', coalesce(sum(p.amount) filter (where p.method = 'transfer'), 0)::int,
    'orders',   count(distinct p.order_id)::int
  )
  from payments p
  join orders o on o.id = p.order_id
  where p.tenant_id = p_tenant_id
    and p.created_at >= p_from and p.created_at <= p_to
    and o.status <> 'cancelled';
$$;
revoke execute on function public._shift_totals(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Pemeriksa peran: true jika pengguna ini owner/manager/cashier toko tersebut.
create or replace function public._can_shift(p_tenant_id uuid, p_managers_only boolean default false)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.tenant_id = p_tenant_id
      and m.role = any (case when p_managers_only then array['owner','manager']
                             else array['owner','manager','cashier'] end)
  );
$$;
revoke execute on function public._can_shift(uuid, boolean) from public, anon, authenticated;

-- Shift yang sedang terbuka (atau null) beserta ringkasan sementara.
create or replace function public.current_shift(p_tenant_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s record;
  t jsonb;
begin
  if not public._can_shift(p_tenant_id) then raise exception 'Anda tidak punya izin'; end if;
  select * into s from shifts where tenant_id = p_tenant_id and closed_at is null;
  if not found then return null; end if;
  t := public._shift_totals(p_tenant_id, s.opened_at, now());
  return jsonb_build_object(
    'id', s.id, 'opened_at', s.opened_at, 'opening_cash', s.opening_cash,
    'cash_sales', t -> 'cash', 'qris_sales', t -> 'qris', 'transfer_sales', t -> 'transfer',
    'order_count', t -> 'orders',
    'expected_cash', s.opening_cash + (t ->> 'cash')::int
  );
end $$;

create or replace function public.open_shift(p_tenant_id uuid, p_opening_cash integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public._can_shift(p_tenant_id) then raise exception 'Anda tidak punya izin'; end if;
  if p_opening_cash is null or p_opening_cash < 0 then raise exception 'Modal awal tidak valid'; end if;
  if p_opening_cash > 1000000000 then raise exception 'Modal awal terlalu besar'; end if;
  if exists (select 1 from shifts where tenant_id = p_tenant_id and closed_at is null) then
    raise exception 'Masih ada shift yang terbuka. Tutup dulu sebelum membuka yang baru';
  end if;
  insert into shifts (tenant_id, opened_by, opening_cash)
  values (p_tenant_id, auth.uid(), p_opening_cash)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.close_shift(
  p_tenant_id uuid, p_shift_id uuid, p_counted_cash integer, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s record;
  t jsonb;
  v_now timestamptz := now();
  v_expected integer;
  v_diff integer;
begin
  if not public._can_shift(p_tenant_id) then raise exception 'Anda tidak punya izin'; end if;
  if p_counted_cash is null or p_counted_cash < 0 then raise exception 'Uang di laci tidak valid'; end if;
  if p_counted_cash > 1000000000 then raise exception 'Jumlah terlalu besar'; end if;
  if p_note is not null and char_length(p_note) > 200 then raise exception 'Catatan maksimal 200 karakter'; end if;

  select * into s from shifts
  where id = p_shift_id and tenant_id = p_tenant_id for update;
  if not found then raise exception 'Shift tidak ditemukan'; end if;
  if s.closed_at is not null then raise exception 'Shift ini sudah ditutup'; end if;

  t := public._shift_totals(p_tenant_id, s.opened_at, v_now);
  v_expected := s.opening_cash + (t ->> 'cash')::int;
  v_diff := p_counted_cash - v_expected;

  update shifts set
    closed_by = auth.uid(), closed_at = v_now,
    cash_sales = (t ->> 'cash')::int, qris_sales = (t ->> 'qris')::int,
    transfer_sales = (t ->> 'transfer')::int, order_count = (t ->> 'orders')::int,
    expected_cash = v_expected, counted_cash = p_counted_cash, difference = v_diff,
    note = nullif(btrim(p_note), '')
  where id = s.id;

  return jsonb_build_object(
    'opening_cash', s.opening_cash, 'cash_sales', t -> 'cash', 'qris_sales', t -> 'qris',
    'transfer_sales', t -> 'transfer', 'order_count', t -> 'orders',
    'expected_cash', v_expected, 'counted_cash', p_counted_cash, 'difference', v_diff
  );
end $$;

-- Riwayat shift: hanya owner/manajer.
create or replace function public.list_shifts(p_tenant_id uuid, p_limit integer default 30) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public._can_shift(p_tenant_id, true) then raise exception 'Anda tidak punya izin'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.opened_at desc) from (
      select s.id, s.opened_at, s.closed_at, s.opening_cash, s.cash_sales, s.qris_sales,
             s.transfer_sales, s.order_count, s.expected_cash, s.counted_cash, s.difference, s.note,
             (select u.email from auth.users u where u.id = s.opened_by) as opened_by_email,
             (select u.email from auth.users u where u.id = s.closed_by) as closed_by_email
      from shifts s
      where s.tenant_id = p_tenant_id and s.closed_at is not null
      order by s.opened_at desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100)
    ) x
  ), '[]'::jsonb);
end $$;

revoke execute on function public.current_shift(uuid) from public, anon;
revoke execute on function public.open_shift(uuid, integer) from public, anon;
revoke execute on function public.close_shift(uuid, uuid, integer, text) from public, anon;
revoke execute on function public.list_shifts(uuid, integer) from public, anon;
grant execute on function public.current_shift(uuid) to authenticated;
grant execute on function public.open_shift(uuid, integer) to authenticated;
grant execute on function public.close_shift(uuid, uuid, integer, text) to authenticated;
grant execute on function public.list_shifts(uuid, integer) to authenticated;
