-- RestoFlow: manajemen staf (daftar, tambah, ubah peran, hapus).
-- Jalankan sekali di Supabase SQL Editor. Aman dijalankan berulang kali.

-- Keanggotaan hanya boleh diubah lewat fungsi di bawah, bukan langsung ke tabel.
revoke insert, update, delete on public.memberships from authenticated;

-- Daftar staf bisnis (email diambil dari akun). Hanya owner/manajer.
create or replace function public.list_staff(p_tenant_id uuid)
returns table (user_id uuid, email text, role text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.tenant_id = p_tenant_id and m.role in ('owner', 'manager')
  ) then
    raise exception 'Hanya owner dan manajer yang dapat melihat daftar staf';
  end if;
  return query
    select m.user_id, u.email::text, m.role, m.created_at
    from memberships m
    join auth.users u on u.id = m.user_id
    where m.tenant_id = p_tenant_id
    order by case m.role when 'owner' then 0 when 'manager' then 1 when 'cashier' then 2 else 3 end,
             m.created_at;
end $$;

-- Tambah staf berdasarkan email (orangnya harus sudah mendaftar akun).
-- Owner boleh menambah manajer/kasir/dapur. Manajer hanya kasir/dapur.
create or replace function public.add_staff(p_tenant_id uuid, p_email text, p_role text)
returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  v_caller text;
  v_user uuid;
begin
  select m.role into v_caller from memberships m
  where m.user_id = auth.uid() and m.tenant_id = p_tenant_id;
  if v_caller is null or v_caller not in ('owner', 'manager') then
    raise exception 'Hanya owner dan manajer yang dapat menambah staf';
  end if;
  if p_role not in ('manager', 'cashier', 'kitchen') then
    raise exception 'Peran tidak valid';
  end if;
  if v_caller = 'manager' and p_role = 'manager' then
    raise exception 'Hanya owner yang dapat menambah manajer';
  end if;

  select u.id into v_user from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'Email belum terdaftar. Minta staf mendaftar dulu di halaman login, lalu coba lagi.';
  end if;

  insert into memberships (tenant_id, user_id, role) values (p_tenant_id, v_user, p_role);
exception when unique_violation then
  raise exception 'Orang ini sudah menjadi anggota bisnis Anda';
end $$;

-- Ubah peran staf. Hanya owner.
create or replace function public.set_staff_role(p_tenant_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_target text;
begin
  if not exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.tenant_id = p_tenant_id and m.role = 'owner'
  ) then
    raise exception 'Hanya owner yang dapat mengubah peran';
  end if;
  if p_role not in ('manager', 'cashier', 'kitchen') then
    raise exception 'Peran tidak valid';
  end if;
  select m.role into v_target from memberships m
  where m.tenant_id = p_tenant_id and m.user_id = p_user_id;
  if v_target is null then raise exception 'Staf tidak ditemukan'; end if;
  if v_target = 'owner' then raise exception 'Peran owner tidak dapat diubah'; end if;
  update memberships set role = p_role where tenant_id = p_tenant_id and user_id = p_user_id;
end $$;

-- Hapus staf. Owner: siapa saja kecuali owner. Manajer: hanya kasir/dapur.
create or replace function public.remove_staff(p_tenant_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_caller text;
  v_target text;
begin
  select m.role into v_caller from memberships m
  where m.user_id = auth.uid() and m.tenant_id = p_tenant_id;
  if v_caller is null or v_caller not in ('owner', 'manager') then
    raise exception 'Hanya owner dan manajer yang dapat menghapus staf';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Anda tidak dapat menghapus diri sendiri';
  end if;
  select m.role into v_target from memberships m
  where m.tenant_id = p_tenant_id and m.user_id = p_user_id;
  if v_target is null then raise exception 'Staf tidak ditemukan'; end if;
  if v_target = 'owner' then raise exception 'Owner tidak dapat dihapus'; end if;
  if v_caller = 'manager' and v_target = 'manager' then
    raise exception 'Hanya owner yang dapat menghapus manajer';
  end if;
  delete from memberships where tenant_id = p_tenant_id and user_id = p_user_id;
end $$;

revoke execute on function public.list_staff(uuid) from public, anon;
revoke execute on function public.add_staff(uuid, text, text) from public, anon;
revoke execute on function public.set_staff_role(uuid, uuid, text) from public, anon;
revoke execute on function public.remove_staff(uuid, uuid) from public, anon;
grant execute on function public.list_staff(uuid) to authenticated;
grant execute on function public.add_staff(uuid, text, text) to authenticated;
grant execute on function public.set_staff_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_staff(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
