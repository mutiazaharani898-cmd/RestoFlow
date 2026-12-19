-- RestoFlow: aktifkan pesanan realtime. Aman dijalankan berulang kali.
-- Setelah ini, pesanan baru dan perubahan status langsung muncul di layar
-- Pesanan dan Dapur tanpa menunggu. Aturan akses (RLS) tetap berlaku:
-- setiap orang hanya menerima kejadian dari bisnisnya sendiri.

do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null;
end $$;
