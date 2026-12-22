import { Suspense } from "react"
import Link from "next/link"

import { HomeDesk } from "@/components/analytics/home-desk"
import { Button } from "@/components/ui/button"
import {
  countStock,
  dayLabel,
  firstName,
  greetingFor,
  locationFloor,
  runningTotals,
  shiftDay,
  sumThrough,
  zonedParts,
  type HomeSnapshot,
} from "@/lib/home-analytics"
import { defaultHomeWidgets, parseHomeWidgets, widgetNeeds, type HomeWidgetPlacement } from "@/lib/home-widgets"
import { loadVisibleBusiness } from "@/lib/load-business"
import { createClient } from "@/lib/supabase/server"
import { DashboardSkeleton } from "@/components/ui/skeleton"

export default function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>
  searchParams: Promise<{ location?: string }>
}) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <HomeContent params={params} searchParams={searchParams} />
    </Suspense>
  )
}

function BusinessMissing() {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="font-heading text-xl font-medium tracking-tight">Business not found</h1>
      <p className="text-sm text-muted-foreground">This business is not available on your account.</p>
      <Button nativeButton={false} render={<Link href="/app" />} className="w-fit">
        Back to portfolio
      </Button>
    </div>
  )
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type OrderRow = {
  id: string
  total: number
  created_at: string
  location_id: string | null
  customer_id: string | null
  status: string
}

async function pages<T>(
  load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const size = 1000
  const first = await load(0, size - 1)
  if (first.error) return []
  const head = first.data ?? []
  if (head.length < size) return head
  const second = await load(size, size * 2 - 1)
  if (second.error) return head
  const next = second.data ?? []
  const rows = head.concat(next)
  if (next.length < size) return rows
  const rest = await Promise.all(
    [2, 3, 4, 5, 6, 7].map((page) => load(page * size, page * size + size - 1)),
  )
  for (const batch of rest) {
    if (batch.error) break
    const data = batch.data ?? []
    rows.push(...data)
    if (data.length < size) break
  }
  return rows
}

function emptySnapshot(input: {
  greeting: string
  dateLine: string
  currency: string
  base: string
  businessId: string
  widgets: HomeWidgetPlacement[]
  layoutSaved: boolean
  places: { id: string; name: string }[]
  selectedLocation: string | null
  monthLabel: string
  weekdayName: string
  todayLabel: string
  nowHour: number
  stock: HomeSnapshot["stock"]
  floor: HomeSnapshot["floor"]
  enabledKeys: string[]
}): HomeSnapshot {
  const days = Array.from({ length: 30 }, () => "")
  return {
    greeting: input.greeting,
    dateLine: input.dateLine,
    currency: input.currency,
    base: input.base,
    businessId: input.businessId,
    widgets: input.widgets,
    layoutSaved: input.layoutSaved,
    analyticsHref: `${input.base}/analytics`,
    places: input.places,
    selectedLocation: input.selectedLocation,
    net: {
      days,
      labels: days,
      revenue: days.map(() => 0),
      counts: days.map(() => 0),
      totalRevenue: 0,
      totalCount: 0,
      todayRevenue: 0,
      todayCount: 0,
      todayLabel: input.todayLabel,
    },
    today: {
      soFar: 0,
      yesterdayNow: 0,
      weekdayNow: 0,
      yesterdayFull: 0,
      credit: 0,
      bills: 0,
      nowHour: input.nowHour,
      weekdayName: input.weekdayName,
      todayRunning: Array.from({ length: 24 }, () => 0),
      yesterdayRunning: Array.from({ length: 24 }, () => 0),
      weekdayRunning: Array.from({ length: 24 }, () => 0),
    },
    month: {
      label: input.monthLabel,
      customers: 0,
      customersPrior: 0,
      units: 0,
      unitsPrior: 0,
      refunds: 0,
      refundsPrior: 0,
      voids: 0,
      voidsPrior: 0,
    },
    top: [],
    stock: input.stock,
    floor: input.floor,
    enabledKeys: input.enabledKeys,
  }
}

async function loadSnapshot(slug: string, locationId: string | null): Promise<HomeSnapshot | null> {
  const supabase = await createClient()
  const [lookup, user] = await Promise.all([
    supabase.from("businesses").select("id, currency, timezone").eq("slug", slug).maybeSingle(),
    supabase.auth.getUser(),
  ])
  const row = lookup.data
  if (!row) return null
  const layoutRow = user.data.user
    ? await supabase
        .from("home_layouts")
        .select("widgets")
        .eq("business_id", row.id)
        .eq("user_id", user.data.user.id)
        .maybeSingle()
    : null
  const saved = parseHomeWidgets(layoutRow?.data?.widgets)
  const widgets = saved ?? defaultHomeWidgets
  const layoutSaved = Boolean(saved)
  const needs = widgetNeeds(widgets)
  const zone = row.timezone || "UTC"
  const now = zonedParts(Date.now(), zone)
  const today = now.day
  const yesterday = shiftDay(today, -1)
  const lastWeekday = shiftDay(today, -7)
  const monthStart = `${today.slice(0, 8)}01`
  const priorMonthEnd = shiftDay(monthStart, -1)
  const priorMonthStart = `${priorMonthEnd.slice(0, 8)}01`
  const days = Array.from({ length: 30 }, (_, index) => shiftDay(today, index - 29))
  const dayIndex = new Map(days.map((day, index) => [day, index]))
  const since = new Date(Date.now() - 70 * 24 * 60 * 60 * 1000).toISOString()
  const [profile, places, orders, returns, credit, tracked, balances, shipments, caps, registers, sessions, lines, catalogRows] = await Promise.all([
    user.data.user
      ? supabase.from("profiles").select("display_name").eq("id", user.data.user.id).maybeSingle()
      : Promise.resolve(null),
    supabase
      .from("locations")
      .select("id, name, stock_warehouse_id")
      .eq("business_id", row.id)
      .eq("kind", "store")
      .eq("is_active", true)
      .order("name"),
    needs.orders
      ? pages<OrderRow>((from, to) =>
          supabase
            .from("orders")
            .select("id, total, created_at, location_id, customer_id, status")
            .eq("business_id", row.id)
            .in("status", ["completed", "void"])
            .gte("created_at", since)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        )
      : Promise.resolve([] as OrderRow[]),
    needs.returns
      ? pages<{ amount: number; created_at: string; order_id: string }>((from, to) =>
          supabase
            .from("sale_returns")
            .select("amount, created_at, order_id")
            .eq("business_id", row.id)
            .gte("created_at", since)
            .range(from, to),
        )
      : Promise.resolve([]),
    needs.credit
      ? pages<{ amount: number; created_at: string; order_id: string | null }>((from, to) =>
          supabase
            .from("payments")
            .select("amount, created_at, order_id")
            .eq("business_id", row.id)
            .eq("method", "on_account")
            .eq("status", "succeeded")
            .gte("created_at", since)
            .range(from, to),
        )
      : Promise.resolve([]),
    needs.stock
      ? pages<{ id: string; reorder_level: number; track_inventory: boolean; product_type: string; status: string }>((from, to) =>
          supabase
            .from("products")
            .select("id, reorder_level, track_inventory, product_type, status")
            .eq("business_id", row.id)
            .eq("track_inventory", true)
            .range(from, to),
        )
      : Promise.resolve([]),
    needs.stock
      ? pages<{ product_id: string; location_id: string; quantity: number }>((from, to) =>
          supabase
            .from("inventory_balances")
            .select("product_id, location_id, quantity")
            .eq("business_id", row.id)
            .range(from, to),
        )
      : Promise.resolve([]),
    needs.stock
      ? pages<{ status: string; stage: string; location_id: string | null; direction: string }>((from, to) =>
          supabase
            .from("shipments")
            .select("status, stage, location_id, direction")
            .eq("business_id", row.id)
            .eq("direction", "inbound")
            .range(from, to),
        )
      : Promise.resolve([]),
    supabase.from("business_capabilities").select("capability_key, enabled").eq("business_id", row.id),
    needs.registers
      ? supabase.from("registers").select("id, name, location_id, status").eq("business_id", row.id)
      : Promise.resolve({ data: [] as { id: string; name: string; location_id: string; status: string }[], error: null }),
    needs.registers
      ? supabase.from("register_sessions").select("register_id, opened_at, status").eq("business_id", row.id).eq("status", "open")
      : Promise.resolve({ data: [] as { register_id: string; opened_at: string; status: string }[], error: null }),
    needs.lines
      ? pages<{
          order_id: string
          description: string
          quantity: number
          line_total: number
          product_id: string | null
        }>((from, to) =>
          supabase
            .from("order_lines")
            .select("order_id, description, quantity, line_total, product_id, orders!inner(created_at)")
            .eq("business_id", row.id)
            .eq("orders.status", "completed")
            .gte("orders.created_at", since)
            .order("id", { ascending: true })
            .range(from, to),
        )
      : Promise.resolve([]),
    needs.catalog
      ? pages<{ id: string; name: string; parent_id: string | null }>((from, to) =>
          supabase
            .from("products")
            .select("id, name, parent_id")
            .eq("business_id", row.id)
            .order("id", { ascending: true })
            .range(from, to),
        )
      : Promise.resolve([]),
  ])
  const enabledKeys = (caps.data ?? []).filter((item) => item.enabled).map((item) => item.capability_key)
  const floor = needs.registers
    ? locationFloor({
        places: places.data ?? [],
        registers: registers.data ?? [],
        sessions: sessions.data ?? [],
        orders,
        zone,
        today,
        yesterday,
      })
    : { open: 0, closed: 0, locations: [] }
  const placeRows = places.data ?? []
  const selected = locationId && placeRows.some((place) => place.id === locationId) ? locationId : null
  const selectedPlace = selected ? placeRows.find((place) => place.id === selected) : null
  const stockPlaces = selected
    ? [selected, selectedPlace?.stock_warehouse_id].filter((id): id is string => Boolean(id))
    : null
  const stock = needs.stock
    ? countStock({
        products: tracked,
        balances,
        shipments,
        locationIds: stockPlaces,
      })
    : { low: 0, inTransit: 0, ready: 0, drafts: 0 }
  const greeting = greetingFor(now.hour, firstName(profile?.data?.display_name ?? "", user.data.user?.email ?? ""))
  let dateLine = today
  let monthLabel = monthStart
  try {
    dateLine = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date())
    monthLabel = new Intl.DateTimeFormat("en-US", { timeZone: zone, month: "long", year: "numeric" }).format(new Date())
  } catch {
    dateLine = today
  }
  const base = {
    greeting,
    dateLine,
    currency: row.currency || "USD",
    base: `/app/${slug}`,
    businessId: row.id,
    widgets,
    layoutSaved,
    places: placeRows,
    selectedLocation: selected,
    monthLabel,
    weekdayName: now.weekday,
    todayLabel: dayLabel(today),
    nowHour: now.hour,
    stock,
    floor,
    enabledKeys,
  }

  const sales = selected ? orders.filter((order) => order.location_id === selected) : orders
  if (sales.length === 0) return emptySnapshot(base)

  const scoped = new Set(sales.map((order) => order.id))

  const gross = new Map(days.map((day) => [day, 0]))
  const counts = new Map(days.map((day) => [day, 0]))
  const refundByDay = new Map(days.map((day) => [day, 0]))
  const hours = (day: string) => {
    const buckets = Array.from({ length: 24 }, () => 0)
    for (const order of sales) {
      if (order.status !== "completed") continue
      const when = zonedParts(order.created_at, zone)
      if (when.day !== day) continue
      buckets[when.hour] += Number(order.total)
    }
    return buckets
  }
  const todayHours = hours(today)
  const yesterdayHours = hours(yesterday)
  const weekdayHours = hours(lastWeekday)

  const monthCustomers = new Set<string>()
  const priorCustomers = new Set<string>()
  let monthVoids = 0
  let priorVoids = 0
  let monthRefunds = 0
  let priorRefunds = 0
  for (const order of sales) {
    const when = zonedParts(order.created_at, zone)
    if (order.status === "void") {
      if (when.day >= monthStart) monthVoids += 1
      else if (when.day >= priorMonthStart && when.day <= priorMonthEnd) priorVoids += 1
      continue
    }
    const total = Number(order.total)
    if (gross.has(when.day)) {
      gross.set(when.day, (gross.get(when.day) ?? 0) + total)
      counts.set(when.day, (counts.get(when.day) ?? 0) + 1)
    }
    if (when.day >= monthStart && order.customer_id) monthCustomers.add(order.customer_id)
    if (when.day >= priorMonthStart && when.day <= priorMonthEnd && order.customer_id) priorCustomers.add(order.customer_id)
  }

  for (const entry of returns) {
    if (selected && !scoped.has(entry.order_id)) continue
    const when = zonedParts(entry.created_at, zone)
    if (refundByDay.has(when.day)) refundByDay.set(when.day, (refundByDay.get(when.day) ?? 0) + Number(entry.amount))
    if (when.day >= monthStart) monthRefunds += 1
    else if (when.day >= priorMonthStart && when.day <= priorMonthEnd) priorRefunds += 1
  }

  let creditSales = 0
  for (const payment of credit) {
    if (selected && (!payment.order_id || !scoped.has(payment.order_id))) continue
    const when = zonedParts(payment.created_at, zone)
    if (when.day === today) creditSales += Number(payment.amount)
  }

  const revenue = days.map((day) => (gross.get(day) ?? 0) - (refundByDay.get(day) ?? 0))
  const billCounts = days.map((day) => counts.get(day) ?? 0)

  const catalogById = new Map(catalogRows.map((product) => [product.id, product]))
  const parentName = new Map(catalogRows.map((product) => [product.id, product.name]))
  const orderDay = new Map(sales.map((order) => [order.id, zonedParts(order.created_at, zone).day]))

  let monthUnits = 0
  let priorUnits = 0
  const products = new Map<string, { revenue: number; sold: number; trend: number[] }>()
  for (const line of lines) {
    const day = orderDay.get(line.order_id)
    if (!day) continue
    const quantity = Number(line.quantity)
    const lineTotal = Number(line.line_total)
    if (day >= monthStart) monthUnits += quantity
    else if (day >= priorMonthStart && day <= priorMonthEnd) priorUnits += quantity
    const slot = dayIndex.get(day)
    if (slot == null) continue
    const product = line.product_id ? catalogById.get(line.product_id) : null
    const name = product?.parent_id
      ? parentName.get(product.parent_id) || product.name
      : product?.name || line.description || "Product"
    const current = products.get(name) ?? { revenue: 0, sold: 0, trend: days.map(() => 0) }
    current.revenue += lineTotal
    current.sold += quantity
    current.trend[slot] += lineTotal
    products.set(name, current)
  }

  const top = [...products.entries()]
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .slice(0, 8)
    .map(([name, figures]) => ({ name, ...figures }))

  return {
    greeting,
    dateLine,
    currency: row.currency || "USD",
    base: `/app/${slug}`,
    businessId: row.id,
    widgets,
    layoutSaved,
    analyticsHref: `/app/${slug}/analytics`,
    places: placeRows,
    selectedLocation: selected,
    net: {
      days,
      labels: days.map(dayLabel),
      revenue,
      counts: billCounts,
      totalRevenue: revenue.reduce((sum, value) => sum + value, 0),
      totalCount: billCounts.reduce((sum, value) => sum + value, 0),
      todayRevenue: revenue[revenue.length - 1] ?? 0,
      todayCount: billCounts[billCounts.length - 1] ?? 0,
      todayLabel: dayLabel(today),
    },
    today: {
      soFar: sumThrough(todayHours, now.hour),
      yesterdayNow: sumThrough(yesterdayHours, now.hour),
      weekdayNow: sumThrough(weekdayHours, now.hour),
      yesterdayFull: yesterdayHours.reduce((sum, value) => sum + value, 0),
      credit: creditSales,
      bills: counts.get(today) ?? 0,
      nowHour: now.hour,
      weekdayName: now.weekday,
      todayRunning: runningTotals(todayHours, now.hour),
      yesterdayRunning: runningTotals(yesterdayHours, null).map((value) => value ?? 0),
      weekdayRunning: runningTotals(weekdayHours, null).map((value) => value ?? 0),
    },
    month: {
      label: monthLabel,
      customers: monthCustomers.size,
      customersPrior: priorCustomers.size,
      units: monthUnits,
      unitsPrior: priorUnits,
      refunds: monthRefunds,
      refundsPrior: priorRefunds,
      voids: monthVoids,
      voidsPrior: priorVoids,
    },
    top,
    stock,
    floor,
    enabledKeys,
  }
}

async function HomeContent({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>
  searchParams: Promise<{ location?: string }>
}) {
  const { businessId } = await params
  const { location } = await searchParams
  const business = await loadVisibleBusiness(businessId)
  if (!business) return <BusinessMissing />
  const selected = location && uuidPattern.test(location) ? location : null
  const snapshot = await loadSnapshot(business.id, selected)
  if (!snapshot) return <BusinessMissing />
  return <HomeDesk snapshot={snapshot} />
}
