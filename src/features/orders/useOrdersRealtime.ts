import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

// Mendengarkan perubahan tabel pesanan milik bisnis ini lewat Supabase Realtime.
// Mengembalikan true jika koneksi realtime aktif. Jika tidak aktif, halaman
// tetap memperbarui diri lewat polling berkala (lihat refetchInterval di tiap halaman).
export function useOrdersRealtime(tenantId: string) {
  const qc = useQueryClient()
  const [live, setLive] = useState(false)

  useEffect(() => {
    const channel = supabase
      .channel(`orders-${tenantId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenantId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['orders'] })
          qc.invalidateQueries({ queryKey: ['kitchen'] })
        },
      )
      .subscribe((status) => {
        setLive(status === 'SUBSCRIBED')
        // Setelah tersambung kembali, ambil data terbaru agar tidak ada yang terlewat
        if (status === 'SUBSCRIBED') {
          qc.invalidateQueries({ queryKey: ['orders'] })
          qc.invalidateQueries({ queryKey: ['kitchen'] })
        }
      })
    return () => {
      setLive(false)
      supabase.removeChannel(channel)
    }
  }, [tenantId, qc])

  return live
}
