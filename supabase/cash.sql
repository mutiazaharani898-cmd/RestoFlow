-- RestoFlow: Kas masuk dan kas keluar (shift kasir tahap 2).
-- Aman dijalankan berulang. Jalankan SETELAH shifts.sql.
-- PENTING: file ini menggantikan current_shift, close_shift, list_shifts dari shifts.sql.
-- Jangan jalankan ulang shifts.sql setelah file ini.

alter table public.shifts add column if not exists cash_in integer;
alter table public.shifts add column if not exists cash_out integer;

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shift_id uuid not null references public.shifts(id) on delete cascade,
  kind text not null check (kind in ('in', 'out')),
  amount integer not null check (amount > 0 and amount <= 1000000000),
  reason text not null check (char_length(reason) between 1 and 100),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists cash_movements_shift_idx on public.cash_movements (shift_id, created_at desc);

alter table public.cash_movements enable row level security;
revoke all on public.cash_movements from authenticated, anon;

-- Total kas masuk/keluar untuk satu shift.
create or replace function public._shift_cash(p_shift_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'in',  coalesce(sum(amount) filter (where kind = 'in'), 0)::int,
    'out', coalesce(sum(amount) filter (where kind = 'out'), 0)::int
  ) from cash_movements where shift_id = p_shift_id;
$$;
revoke execute on function public._shift_cash(uuid) from public, anon, authenticated;

create or replace function public.current_shift(p_tenant_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s record;
  t jsonb;
  c jsonb;
begin
  if not public._can_shift(p_tenant_id) then raise exception 'Anda tidak punya izin'; end if;
  select * into s from shifts where tenant_id = p_tenant_id and closed_at is null;
  if not found then return null; end if;
  t := public._shift_totals(p_tenant_id, s.opened_at, now());
  c := public._shift_cash(s.id);
  return jsonb_build_object(
    'id', s.id, 'opened_at', s.opened_at, 'opening_cash', s.opening_cash,
    'cash_sales', t -> 'cash', 'qris_sales', t -> 'qris', 'transfer_sales', t -> 'transfer',
    'order_count', t -> 'orders',
    'cash_in', c -> 'in', 'cash_out', c -> 'out',
    'expected_cash', s.opening_cash + (t ->> 'cash')::int + (c ->> 'in')::int - (c ->> 'out')::int,
    'movements', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount,
                                          'reason', m.reason, 'created_at', m.created_at)
                       order by m.created_at desc)
      from (select * from cash_movements where shift_id = s.id order by created_at desc limit 50) m
    ), '[]'::jsonb)
  );
end $$;

-- Catat kas masuk ('in') atau kas keluar ('out') pada shift yang sedang terbuka.
create or replace function public.add_cash_movement(
  p_tenant_id uuid, p_kind text, p_amount integer, p_reason text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s record;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_expected integer;
  v_id uuid;
begin
  if not public._can_shift(p_tenant_id) then raise exception 'Anda tidak punya izin'; end if;
  if p_kind not in ('in', 'out') then raise exception 'Jenis kas tidak valid'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Jumlah harus lebih dari 0'; end if;
  if p_amount > 1000000000 then raise exception 'Jumlah terlalu besar'; end if;
  if v_reason = '' then raise exception 'Alasan wajib diisi'; end if;
  if char_length(v_reason) > 100 then raise exception 'Alasan maksimal 100 karakter'; end if;

  -- Kunci shift agar dua pencatatan bersamaan tidak saling menimpa.
  select * into s from shifts where tenant_id = p_tenant_id and closed_at is null for update;
  if not found then raise exception 'Buka shift dulu sebelum mencatat kas'; end if;

  if p_kind = 'out' then
    v_expected := (public.current_shift(p_tenant_id) ->> 'expected_cash')::int;
    if p_amount > v_expected then
      raise exception 'Uang di laci tidak cukup untuk jumlah ini';
    end if;
  end if;

  insert into cash_movements (tenant_id, shift_id, kind, amount, reason, created_by)
  values (p_tenant_id, s.id, p_kind, p_amount, v_reason, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Hapus catatan yang salah ketik: hanya owner/manajer, hanya saat shiftnya masih terbuka.
create or replace function public.delete_cash_movement(p_tenant_id uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m record;
begin
  if not public._can_shift(p_tenant_id, true) then raise exception 'Hanya owner dan manajer yang boleh menghapus'; end if;
  select cm.* into m from cash_movements cm
  join shifts s on s.id = cm.shift_id and s.closed_at is null
  where cm.id = p_id and cm.tenant_id = p_tenant_id;
  if not found then raise exception 'Catatan tidak ditemukan atau shiftnya sudah ditutup'; end if;
  delete from cash_movements where id = m.id;
end $$;

create or replace function public.close_shift(
  p_tenant_id uuid, p_shift_id uuid, p_counted_cash integer, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s record;
  t jsonb;
  c jsonb;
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
  c := public._shift_cash(s.id);
  v_expected := s.opening_cash + (t ->> 'cash')::int + (c ->> 'in')::int - (c ->> 'out')::int;
  v_diff := p_counted_cash - v_expected;

  update shifts set
    closed_by = auth.uid(), closed_at = v_now,
    cash_sales = (t ->> 'cash')::int, qris_sales = (t ->> 'qris')::int,
    transfer_sales = (t ->> 'transfer')::int, order_count = (t ->> 'orders')::int,
    cash_in = (c ->> 'in')::int, cash_out = (c ->> 'out')::int,
    expected_cash = v_expected, counted_cash = p_counted_cash, difference = v_diff,
    note = nullif(btrim(p_note), '')
  where id = s.id;

  return jsonb_build_object(
    'opening_cash', s.opening_cash, 'cash_sales', t -> 'cash', 'qris_sales', t -> 'qris',
    'transfer_sales', t -> 'transfer', 'order_count', t -> 'orders',
    'cash_in', c -> 'in', 'cash_out', c -> 'out',
    'expected_cash', v_expected, 'counted_cash', p_counted_cash, 'difference', v_diff
  );
end $$;

create or replace function public.list_shifts(p_tenant_id uuid, p_limit integer default 30) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public._can_shift(p_tenant_id, true) then raise exception 'Anda tidak punya izin'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.opened_at desc) from (
      select s.id, s.opened_at, s.closed_at, s.opening_cash, s.cash_sales, s.qris_sales,
             s.transfer_sales, s.order_count,
             coalesce(s.cash_in, 0) as cash_in, coalesce(s.cash_out, 0) as cash_out,
             s.expected_cash, s.counted_cash, s.difference, s.note,
             (select u.email from auth.users u where u.id = s.opened_by) as opened_by_email,
             (select u.email from auth.users u where u.id = s.closed_by) as closed_by_email
      from shifts s
      where s.tenant_id = p_tenant_id and s.closed_at is not null
      order by s.opened_at desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100)
    ) x
  ), '[]'::jsonb);
end $$;

revoke execute on function public.add_cash_movement(uuid, text, integer, text) from public, anon;
revoke execute on function public.delete_cash_movement(uuid, uuid) from public, anon;
grant execute on function public.add_cash_movement(uuid, text, integer, text) to authenticated;
grant execute on function public.delete_cash_movement(uuid, uuid) to authenticated;
-- Pastikan hak fungsi yang didefinisikan ulang tetap benar.
revoke execute on function public.current_shift(uuid) from public, anon;
revoke execute on function public.close_shift(uuid, uuid, integer, text) from public, anon;
revoke execute on function public.list_shifts(uuid, integer) from public, anon;
grant execute on function public.current_shift(uuid) to authenticated;
grant execute on function public.close_shift(uuid, uuid, integer, text) to authenticated;
grant execute on function public.list_shifts(uuid, integer) to authenticated;
