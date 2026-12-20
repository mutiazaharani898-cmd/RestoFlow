import { useState } from 'react'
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
  Menu,
  X,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Membership } from '../auth/useMembership'
import InstallButton from '../pwa/InstallButton'
import { DEVELOPER } from '../../lib/developer'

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
  // Di layar kecil (HP) menu samping disembunyikan dan dibuka lewat tombol menu.
  const [open, setOpen] = useState(false)
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-burgundy-700 px-4 py-3 text-white md:hidden">
        <button aria-label="Buka menu" onClick={() => setOpen(true)} className="-ml-1 rounded-lg p-1.5 hover:bg-white/10">
          <Menu size={22} />
        </button>
        <span className="text-lg font-semibold">RestoFlow</span>
      </header>
      {open && (
        <div
          data-testid="drawer-backdrop"
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        className={`${open ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-40 w-64 flex-col overflow-y-auto bg-burgundy-700 p-4 text-white md:static md:flex md:w-60 md:shrink-0 md:overflow-visible`}
      >
        <div className="mb-8 flex items-center justify-between px-2">
          <span className="text-xl font-semibold">RestoFlow</span>
          <button aria-label="Sembunyikan menu" onClick={() => setOpen(false)} className="rounded-lg p-1 hover:bg-white/10 md:hidden">
            <X size={20} />
          </button>
        </div>
        <nav className="flex-1 space-y-1">
          {links
            .filter((l) => l.roles.includes(membership.role))
            .map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setOpen(false)}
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
        <InstallButton />
        <button
          onClick={() => supabase.auth.signOut()}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/80 hover:bg-white/10"
        >
          <LogOut size={18} strokeWidth={1.75} /> Keluar
        </button>
        <p className="mt-4 px-3 text-[11px] leading-snug text-white/40">
          Developer: {DEVELOPER.name}
          <br />
          {DEVELOPER.role}
        </p>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <Outlet context={membership} />
      </main>
    </div>
  )
}
