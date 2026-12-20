import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './features/auth/AuthContext'
import { useMembership } from './features/auth/useMembership'
import LoginPage from './features/auth/LoginPage'
import OnboardingPage from './features/auth/OnboardingPage'
import AppLayout from './features/dashboard/AppLayout'
import DashboardPage from './features/dashboard/DashboardPage'
import MenuPage from './features/menu/MenuPage'
import PosPage from './features/pos/PosPage'
import OrdersPage from './features/orders/OrdersPage'
import InventoryPage from './features/inventory/InventoryPage'
import SettingsPage from './features/settings/SettingsPage'
import StaffPage from './features/staff/StaffPage'
import KitchenPage from './features/kitchen/KitchenPage'
import PublicMenuPage from './features/public/PublicMenuPage'
import QrTablesPage from './features/qr/QrTablesPage'
import ShiftPage from './features/shift/ShiftPage'
import ProfitPage from './features/profit/ProfitPage'
import { supabase } from './lib/supabase'

const Splash = () => (
  <div className="grid min-h-screen place-items-center text-burgundy-700">Memuat...</div>
)

function AuthedApp() {
  const { session, loading } = useAuth()
  const { data: membership, isLoading, error } = useMembership(session?.user.id)

  if (loading) return <Splash />
  if (!session) return <LoginPage />
  if (isLoading) return <Splash />

  if (error) {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="max-w-md rounded-xl bg-white p-6 ring-1 ring-pink-baby-200">
          <h1 className="mb-2 font-semibold text-burgundy-700">Gagal memuat data bisnis</h1>
          <p className="mb-4 break-words text-sm text-red-700">{error.message}</p>
          <button
            onClick={() => supabase.auth.signOut()}
            className="rounded-lg bg-burgundy-700 px-4 py-2 text-sm font-medium text-white hover:bg-burgundy-600"
          >
            Keluar
          </button>
        </div>
      </div>
    )
  }

  if (!membership) return <OnboardingPage />

  return (
    <Routes>
      <Route element={<AppLayout membership={membership} />}>
        <Route index element={<DashboardPage />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="kasir" element={<PosPage />} />
        <Route path="pesanan" element={<OrdersPage />} />
        <Route path="inventori" element={<InventoryPage />} />
        <Route path="pengaturan" element={<SettingsPage />} />
        <Route path="staf" element={<StaffPage />} />
        <Route path="dapur" element={<KitchenPage />} />
        <Route path="qr-meja" element={<QrTablesPage />} />
        <Route path="shift" element={<ShiftPage />} />
        <Route path="laba" element={<ProfitPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

// Halaman pelanggan (/m/kode) terbuka tanpa login; semua halaman lain memerlukan login.
export default function App() {
  return (
    <Routes>
      <Route path="/m/:code" element={<PublicMenuPage />} />
      <Route path="*" element={<AuthedApp />} />
    </Routes>
  )
}
