// RestoFlow service worker (sederhana, tanpa pustaka).
// - Hanya menyentuh file milik situs sendiri. Permintaan ke Supabase (data, login) TIDAK pernah disimpan.
// - File aplikasi bernama hash (/assets/...) disimpan agar pembukaan berikutnya cepat.
// - Halaman aplikasi selalu diminta dari jaringan, sehingga versi baru langsung terpakai setelah deploy.
// - Jika tidak ada internet, tampil halaman "Tidak ada koneksi" (bukan layar putih).
const VERSION = 'v1'
const ASSET_CACHE = `restoflow-assets-${VERSION}`
const OFFLINE_CACHE = `restoflow-offline-${VERSION}`
const OFFLINE_URL = '/offline.html'
const MAX_ASSETS = 80

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, '/icons/icon-192.png']))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('restoflow-') && key !== ASSET_CACHE && key !== OFFLINE_CACHE) {
          await caches.delete(key)
        }
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()),
    )
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(req))
  }
})

async function cacheFirst(req) {
  const cache = await caches.open(ASSET_CACHE)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  const type = res.headers.get('content-type') || ''
  // Jangan simpan halaman HTML yang menyamar sebagai file aplikasi (file lama yang sudah tidak ada).
  if (res.status === 200 && !type.includes('text/html')) {
    cache.put(req, res.clone())
    trim(cache)
  }
  return res
}

async function trim(cache) {
  const keys = await cache.keys()
  if (keys.length > MAX_ASSETS) {
    await Promise.all(keys.slice(0, keys.length - MAX_ASSETS).map((k) => cache.delete(k)))
  }
}
