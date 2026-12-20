// Tab peran di halaman login hanya menentukan halaman tujuan setelah masuk.
// Hak akses tetap ditentukan oleh peran akun yang sebenarnya.
export type LoginTab = 'owner' | 'cashier' | 'kitchen'

const KEY = 'rf-landing'
const TTL_MS = 15_000 // hanya berlaku sesaat setelah login

export function saveLanding(tab: LoginTab) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ tab, at: Date.now() }))
  } catch {
    /* abaikan */
  }
}

export function readLanding(): LoginTab | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as { tab?: LoginTab; at?: number }
    if (!v.tab || !v.at || Date.now() - v.at > TTL_MS) return null
    return v.tab
  } catch {
    return null
  }
}

export function clearLanding() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* abaikan */
  }
}

// Halaman tujuan, atau null untuk halaman utama biasa. Tab yang tidak cocok dengan peran diabaikan.
export function landingFor(tab: LoginTab | null, role: string): string | null {
  if (tab === 'cashier' && ['owner', 'manager', 'cashier'].includes(role)) return '/kasir'
  if (tab === 'kitchen' && ['owner', 'manager', 'kitchen'].includes(role)) return '/dapur'
  return null
}

const MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, 'Email atau password salah.'],
  [/email not confirmed/i, 'Email belum dikonfirmasi. Cek kotak masuk email Anda.'],
  [/already registered|already been registered/i, 'Email ini sudah terdaftar. Silakan masuk.'],
  [/password should be at least/i, 'Password minimal 6 karakter.'],
  [/rate limit|too many/i, 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.'],
  [/failed to fetch|network/i, 'Tidak bisa terhubung ke server. Periksa koneksi internet Anda.'],
]

export function authMessage(message: string): string {
  return MESSAGES.find(([re]) => re.test(message))?.[1] ?? message
}
