// Satu sumber aturan: peran mana yang boleh membuka halaman mana.
// Dipakai oleh menu samping DAN penjaga alamat, supaya keduanya selalu sama.
export type Role = 'owner' | 'manager' | 'cashier' | 'kitchen'

const ALL: Role[] = ['owner', 'manager', 'cashier', 'kitchen']

export const ROUTE_ROLES: Record<string, Role[]> = {
  '/': ALL,
  '/kasir': ['owner', 'manager', 'cashier'],
  '/shift': ['owner', 'manager', 'cashier'],
  '/laba': ['owner'], // laba dan modal: khusus owner
  '/dapur': ['owner', 'manager', 'kitchen'],
  '/pesanan': ALL,
  '/menu': ALL,
  '/inventori': ['owner', 'manager'],
  '/qr-meja': ['owner', 'manager'],
  '/staf': ['owner', 'manager'],
  '/pengaturan': ['owner', 'manager'],
}

export function canOpen(path: string, role: string) {
  const allowed = ROUTE_ROLES[path]
  return !!allowed && allowed.includes(role as Role)
}

// Halaman awal tiap peran (tujuan pengalihan bila mengetik alamat yang tidak boleh).
export function homeFor(role: string) {
  if (role === 'kitchen') return '/dapur'
  if (role === 'cashier') return '/kasir'
  return '/'
}
