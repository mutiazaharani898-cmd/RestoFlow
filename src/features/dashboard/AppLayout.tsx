import { NavLink, Outlet } from 'react-router-dom'
import {
  LayoutDashboard,
  UtensilsCrossed,
  ReceiptText,
  ShoppingCart,
  Boxes,
  Settings,
  Users,
  ChefHat,
  QrCode,
  Wallet,
  TrendingUp,
  LogOut,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Membership } from '../auth/useMembership'

const allRoles = ['owner', 'manager', 'cashier', 'kitchen']

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: allRoles },
  { to: '/kasir', label: 'Kasir', icon: ShoppingCart, end: false, roles: ['owner', 'manager', 'cashier'] },
  { to: '/shift', label: 'Shift', icon: Wallet, end: false, roles: ['owner', 'manager', 'cashier'] },
  { to: '/laba', label: 'Laba', icon: TrendingUp, end: false, roles: ['owner', 'manager'] },
  { to: '/dapur', label: 'Dapur', icon: ChefHat, end: false, roles: ['owner', 'manager', 'kitchen'] },
  { to: '/pesanan', label: 'Pesanan', icon: ReceiptText, end: false, roles: allRoles },
  { to: '/menu', label: 'Menu', icon: UtensilsCrossed, end: false, roles: allRoles },
  { to: '/inventori', label: 'Inventori', icon: Boxes, end: false, roles: ['owner', 'manager'] },
  { to: '/qr-meja', label: 'QR Meja', icon: QrCode, end: false, roles: ['owner', 'manager'] },
  { to: '/staf', label: 'Staf', icon: Users, end: false, roles: ['owner', 'manager'] },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings, end: false, roles: ['owner', 'manager'] },
]
const soon: { label: string; icon: typeof Boxes }[] = []

export default function AppLayout({ membership }: { membership: Membership }) {
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col bg-burgundy-700 p-4 text-white">
        <div className="mb-8 px-2 text-xl font-semibold">RestoFlow</div>
        <nav className="flex-1 space-y-1">
          {links
            .filter((l) => l.roles.includes(membership.role))
            .map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${
                    isActive ? 'bg-white/15' : 'text-white/80 hover:bg-white/10'
                  }`
                }
              >
                <Icon size={18} strokeWidth={1.75} /> {label}
              </NavLink>
            ))}
          {soon.map(({ label, icon: Icon }) => (
            <div
              key={label}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/40"
            >
              <Icon size={18} strokeWidth={1.75} /> {label}
              <span className="ml-auto rounded bg-white/10 px-1.5 text-xs">Segera</span>
            </div>
          ))}
        </nav>
        <button
          onClick={() => supabase.auth.signOut()}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/80 hover:bg-white/10"
        >
          <LogOut size={18} strokeWidth={1.75} /> Keluar
        </button>
      </aside>
      <main className="min-w-0 flex-1 p-8">
        <Outlet context={membership} />
      </main>
    </div>
  )
}
