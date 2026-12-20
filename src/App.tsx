import { useEffect, useState } from 'react'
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
import SplashScreen from './features/splash/SplashScreen'
import { canOpen, homeFor } from './lib/access'
import { clearLanding, landingFor, readLanding } from './lib/landing'
import { supabase } from './lib/supabase'

const Loading = () => (
  <div className="grid min-h-screen place-items-center text-burgundy-700">Memuat...</div>
)

// Halaman utama: setelah login, arahkan ke Kasir atau Dapur sesuai tab yang dipilih (jika perannya cocok).
function IndexGate({ role }: { role: string }) {
  const [target] = useState(() => landingFor(readLanding(), role))
  useEffect(() => {
    clearLanding()
  }, [])
  if (target) return <Navigate to={target} replace />
  return <DashboardPage />
}

// Penjaga alamat: peran yang tidak berhak dialihkan ke halaman awalnya (bukan sekadar menu disembunyikan).
function Guard({ path, role, children }: { path: string; role: string; children: React.ReactNode }) {
  if (!canOpen(path, role)) return <Navigate to={homeFor(role)} replace />
  return <>{children}</>
}

function AuthedContent() {
  const { session, loading } = useAuth()
  const { data: membership, isLoading, error } = useMembership(session?.user.id)

  if (loading) return <Loading />
  if (!session) return <LoginPage />
  if (isLoading) return <Loading />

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
        <Route index element={<IndexGate role={membership.role} />} />
        <Route path="menu" element={<Guard path="/menu" role={membership.role}><MenuPage /></Guard>} />
        <Route path="kasir" element={<Guard path="/kasir" role={membership.role}><PosPage /></Guard>} />
        <Route path="pesanan" element={<Guard path="/pesanan" role={membership.role}><OrdersPage /></Guard>} />
        <Route path="inventori" element={<Guard path="/inventori" role={membership.role}><InventoryPage /></Guard>} />
        <Route path="pengaturan" element={<Guard path="/pengaturan" role={membership.role}><SettingsPage /></Guard>} />
        <Route path="staf" element={<Guard path="/staf" role={membership.role}><StaffPage /></Guard>} />
        <Route path="dapur" element={<Guard path="/dapur" role={membership.role}><KitchenPage /></Guard>} />
        <Route path="qr-meja" element={<Guard path="/qr-meja" role={membership.role}><QrTablesPage /></Guard>} />
        <Route path="shift" element={<Guard path="/shift" role={membership.role}><ShiftPage /></Guard>} />
        <Route path="laba" element={<Guard path="/laba" role={membership.role}><ProfitPage /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

const SPLASH_KEY = 'rf-splash'

// Layar pembuka tampil sekali per sesi, dilewati bagi yang memilih mengurangi animasi.
function shouldShowSplash() {
  if (import.meta.env.VITE_DISABLE_SPLASH) return false
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    return sessionStorage.getItem(SPLASH_KEY) !== '1'
  } catch {
    return false
  }
}

function AuthedApp() {
  const { session, loading } = useAuth()
  const { isLoading } = useMembership(session?.user.id)
  const [showSplash, setShowSplash] = useState(shouldShowSplash)
  const ready = !loading && (!session || !isLoading)

  return (
    <>
      {showSplash && (
        <SplashScreen
          ready={ready}
          onDone={() => {
            try {
              sessionStorage.setItem(SPLASH_KEY, '1')
            } catch {
              /* abaikan */
            }
            setShowSplash(false)
          }}
        />
      )}
      <AuthedContent />
    </>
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
