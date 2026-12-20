import { useState, type ReactNode } from 'react'
import { Link, Navigate, useOutletContext } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BarChart3, Table2 } from 'lucide-react'
import type { Membership } from '../auth/useMembership'
import { rupiah, rupiahCompact } from '../../lib/format'
import { useCountUp } from '../../lib/motion'
import { useDashboard, type Summary } from './useDashboard'

// Warna grafik: burgundy = data utama, mauve = data pendukung (kontras 3,4:1 pada putih)
const PRIMARY = '#6d1a36'
const MUTED = '#b07b94'
const INK = '#1f1217'
const INK_SOFT = '#6b5560'
const GRID = '#f0e4e9'
const AXIS_TICK = { fill: INK_SOFT, fontSize: 12 }

const ranges = [
  { days: 7, label: '7 hari' },
  { days: 30, label: '30 hari' },
]

type Day = Summary['daily'][number]
type Hour = Summary['hourly'][number]
type Top = Summary['top_products'][number]

const shortDay = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
const longDay = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  })
const hh = (h: number) => String(h).padStart(2, '0')

type TipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> }

// Nilai di depan, keterangan menyusul (pembaca sudah tahu seri-nya, ia butuh angkanya)
function tooltipBox<T>(render: (d: T) => ReactNode) {
  return function TooltipBox({ active, payload }: TipProps) {
    const d = payload?.[0]?.payload as T | undefined
    if (!active || !d) return null
    return (
      <div className="rounded-lg bg-white px-3 py-2 shadow-md ring-1 ring-pink-baby-200">
        {render(d)}
      </div>
    )
  }
}

function StatTile({
  label,
  value,
  format,
  hint,
  hero,
  index = 0,
}: {
  label: string
  value: number
  format: (n: number) => string
  hint?: string
  hero?: boolean
  index?: number
}) {
  const shown = useCountUp(value)
  return (
    <div
      className="rf-pop rf-lift rounded-xl bg-white p-5 ring-1 ring-pink-baby-200"
      style={{ animationDelay: `${index * 90}ms` }}
    >
      <p className="text-sm text-ink-900/60">{label}</p>
      <p
        className={`mt-2 font-semibold tabular-nums text-burgundy-700 ${
          hero ? 'text-5xl leading-none' : 'text-2xl'
        }`}
      >
        {format(shown)}
      </p>
      {hint && <p className="mt-2 text-xs text-ink-900/50">{hint}</p>}
    </div>
  )
}

function ChartCard({
  title,
  subtitle,
  table,
  className = '',
  index = 0,
  children,
}: {
  index?: number
  title: string
  subtitle?: string
  table: { head: string[]; rows: (string | number)[][] }
  className?: string
  children: ReactNode
}) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section
      className={`rf-pop rf-lift rounded-xl bg-white p-5 ring-1 ring-pink-baby-200 ${className}`}
      style={{ animationDelay: `${index * 90}ms` }}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {subtitle && <p className="text-sm text-ink-900/60">{subtitle}</p>}
        </div>
        <button
          onClick={() => setAsTable(!asTable)}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-burgundy-700 hover:underline"
        >
          {asTable ? <BarChart3 size={14} /> : <Table2 size={14} />}
          {asTable ? 'Lihat grafik' : 'Lihat tabel'}
        </button>
      </div>
      {asTable ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-burgundy-700">
              <tr>
                {table.head.map((h) => (
                  <th key={h} className="py-1.5 pr-4 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-t border-pink-baby-200/70">
                  {r.map((c, j) => (
                    <td key={j} className="py-1.5 pr-4">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  )
}

// Kerangka kosong berdenyut selagi data dimuat, supaya halaman tidak terasa kosong.
function DashboardSkeleton() {
  const block = 'animate-pulse rounded-xl bg-pink-baby-200/60 motion-reduce:animate-none'
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Memuat laporan...</span>
      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${block} h-28`} />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className={`${block} h-72 xl:col-span-2`} />
        <div className={`${block} h-72`} />
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const membership = useOutletContext<Membership>()
  const canSeeReports = ['owner', 'manager'].includes(membership.role)
  const [days, setDays] = useState(7)
  const { data, error, isFetching } = useDashboard(membership.tenant_id, days, canSeeReports)

  const header = (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{membership.tenants.name}</h1>
        <p className="text-sm text-ink-900/60">Peran Anda: {membership.role}</p>
      </div>
      {canSeeReports && (
        <div className="flex gap-2" role="group" aria-label="Rentang waktu">
          {ranges.map((r) => (
            <button
              key={r.days}
              onClick={() => setDays(r.days)}
              aria-pressed={days === r.days}
              className={`rounded-full px-4 py-1.5 text-sm ${
                days === r.days
                  ? 'bg-burgundy-700 text-white'
                  : 'bg-white text-burgundy-700 ring-1 ring-pink-baby-200 hover:bg-pink-baby-200'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )

  if (membership.role === 'kitchen') return <Navigate to="/dapur" replace />

  if (!canSeeReports) {
    return (
      <div>
        {header}
        <div className="rounded-xl bg-white p-6 ring-1 ring-pink-baby-200">
          <p className="font-medium">Laporan penjualan hanya untuk owner dan manajer.</p>
          <p className="mt-1 text-sm text-ink-900/60">
            Gunakan menu <Link className="text-burgundy-700 underline" to="/pesanan">Pesanan</Link>{' '}
            untuk memantau pesanan yang sedang berjalan.
          </p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div>
        {header}
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          Gagal memuat laporan: {error.message}
        </p>
      </div>
    )
  }

  if (!data) {
    return (
      <div>
        {header}
        <DashboardSkeleton />
      </div>
    )
  }

  const totalOrders = data.daily.reduce((s, d) => s + d.orders, 0)
  const avg = data.today_orders > 0 ? Math.round(data.today_sales / data.today_orders) : 0
  const maxHour = Math.max(...data.hourly.map((h) => h.orders))
  const peak = data.hourly.find((h) => h.orders === maxHour)
  const topHeight = Math.max(160, data.top_products.length * 44 + 8)

  return (
    <div>
      {header}

      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
        <StatTile hero index={0} label="Penjualan hari ini" value={data.today_sales} format={rupiah} />
        <StatTile index={1} label="Pesanan hari ini" value={data.today_orders} format={String} />
        <StatTile
          index={2}
          label="Pesanan aktif"
          value={data.active_orders}
          format={String}
          hint="Baru, diproses, atau siap"
        />
        <StatTile
          index={3}
          label="Rata-rata per pesanan"
          value={avg}
          format={rupiah}
          hint="Dari pesanan hari ini"
        />
      </div>

      {totalOrders === 0 ? (
        <div className="rounded-xl bg-white p-8 text-center ring-1 ring-pink-baby-200">
          <p className="font-medium">Belum ada penjualan dalam {days} hari terakhir.</p>
          <p className="mt-1 text-sm text-ink-900/60">
            Grafik akan muncul setelah pesanan pertama dibuat di{' '}
            <Link className="text-burgundy-700 underline" to="/kasir">
              Kasir
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className={`grid gap-6 xl:grid-cols-3 ${isFetching ? 'opacity-70' : ''}`}>
          <ChartCard
            index={4}
            className="xl:col-span-2"
            title={`Penjualan ${days} hari terakhir`}
            subtitle="Total penjualan per hari, tidak termasuk pesanan batal"
            table={{
              head: ['Tanggal', 'Penjualan', 'Pesanan'],
              rows: data.daily.map((d) => [longDay(d.day), rupiah(d.sales), d.orders]),
            }}
          >
            <div
              className="h-64"
              role="img"
              aria-label={`Grafik garis penjualan ${days} hari terakhir`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.daily} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis
                    dataKey="day"
                    tickFormatter={shortDay}
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={{ stroke: GRID }}
                    minTickGap={24}
                  />
                  <YAxis
                    tickFormatter={rupiahCompact}
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                  />
                  <Tooltip
                    cursor={{ stroke: INK_SOFT, strokeWidth: 1 }}
                    content={tooltipBox<Day>((d) => (
                      <>
                        <p className="font-semibold" style={{ color: INK }}>
                          {rupiah(d.sales)}
                        </p>
                        <p className="text-xs" style={{ color: INK_SOFT }}>
                          {longDay(d.day)} · {d.orders} pesanan
                        </p>
                      </>
                    ))}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    stroke={PRIMARY}
                    strokeWidth={2}
                    fill={PRIMARY}
                    fillOpacity={0.1}
                    dot={false}
                    activeDot={{ r: 5, fill: PRIMARY, stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            index={5}
            title="Produk terlaris"
            subtitle={`Jumlah terjual, ${days} hari terakhir`}
            table={{
              head: ['Produk', 'Terjual', 'Pendapatan'],
              rows: data.top_products.map((p) => [p.name, p.qty, rupiah(p.revenue)]),
            }}
          >
            <div
              style={{ height: topHeight }}
              role="img"
              aria-label="Grafik batang produk terlaris"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={data.top_products}
                  margin={{ top: 0, right: 36, bottom: 0, left: 0 }}
                >
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={150}
                    tick={{ fill: INK, fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)}
                  />
                  <Tooltip
                    cursor={{ fill: PRIMARY, fillOpacity: 0.06 }}
                    content={tooltipBox<Top>((p) => (
                      <>
                        <p className="font-semibold" style={{ color: INK }}>
                          {p.qty} terjual
                        </p>
                        <p className="text-xs" style={{ color: INK_SOFT }}>
                          {p.name} · {rupiah(p.revenue)}
                        </p>
                      </>
                    ))}
                  />
                  <Bar
                    dataKey="qty"
                    fill={PRIMARY}
                    barSize={18}
                    radius={[0, 4, 4, 0]}
                    activeBar={{ fill: '#8a2348' }}
                  >
                    <LabelList dataKey="qty" position="right" fill={INK} fontSize={12} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            index={6}
            className="xl:col-span-3"
            title="Jam ramai"
            subtitle={
              peak && maxHour > 0
                ? `Jumlah pesanan per jam, ${days} hari terakhir. Jam puncak: ${hh(peak.hour)}.00 (${maxHour} pesanan)`
                : `Jumlah pesanan per jam, ${days} hari terakhir`
            }
            table={{
              head: ['Jam', 'Pesanan'],
              rows: data.hourly.map((h) => [`${hh(h.hour)}.00`, h.orders]),
            }}
          >
            <div
              className="h-56"
              role="img"
              aria-label="Grafik kolom jumlah pesanan per jam"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.hourly} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis
                    dataKey="hour"
                    tickFormatter={(h: number) => hh(h)}
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={{ stroke: GRID }}
                    interval={2}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={false}
                    width={28}
                  />
                  <Tooltip
                    cursor={{ fill: PRIMARY, fillOpacity: 0.06 }}
                    content={tooltipBox<Hour>((h) => (
                      <>
                        <p className="font-semibold" style={{ color: INK }}>
                          {h.orders} pesanan
                        </p>
                        <p className="text-xs" style={{ color: INK_SOFT }}>
                          Pukul {hh(h.hour)}.00 - {hh(h.hour)}.59
                        </p>
                      </>
                    ))}
                  />
                  <Bar
                    dataKey="orders"
                    barSize={14}
                    radius={[4, 4, 0, 0]}
                    activeBar={{ fill: '#8a2348' }}
                  >
                    {data.hourly.map((h) => (
                      <Cell
                        key={h.hour}
                        fill={maxHour > 0 && h.orders === maxHour ? PRIMARY : MUTED}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>
      )}
    </div>
  )
}
