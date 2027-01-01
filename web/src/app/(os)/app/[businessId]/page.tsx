import { Suspense } from "react"
import Link from "next/link"

import { HomeDesk } from "@/components/analytics/home-desk"
import { Button } from "@/components/ui/button"
import {
  clockInZone,
  dayLabel,
  firstName,
  greetingFor,
  hoursOpen,
  runningTotals,
  sumThrough,
  zonedParts,
  type HomeSnapshot,
} from "@/lib/home-analytics"
import { defaultHomeWidgets, parseHomeWidgets, type HomeWidgetPlacement } from "@/lib/home-widgets"
import { loadVisibleBusiness } from "@/lib/load-business"
import { previewDeskRoot } from "@/lib/preview/request"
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

type SnapshotPayload = {
  currency?: string
  timezone?: string
  display_name?: string
  widgets?: unknown
  places?: { id: string; name: string }[]
  enabled_keys?: string[]
  selected_location?: string | null
  has_sales?: boolean
  days?: string[]
  revenue?: number[]
  counts?: number[]
  today_hours?: number[]
  yesterday_hours?: number[]
  weekday_hours?: number[]
  month_customers?: number
  prior_customers?: number
  month_units?: number
  prior_units?: number
  month_refunds?: number
  prior_refunds?: number
  month_voids?: number
  prior_voids?: number
  credit?: number
  top?: { name: string; revenue: number; sold: number; trend: number[] }[]
  stock?: HomeSnapshot["stock"]
  floor?: {
    open: number
    closed: number
    locations: {
      id: string
      name: string
      open: boolean
      register: string | null
      registerId: string | null
      openedAt: string | null
      revenue: number
      bills: number
      yesterday: number
    }[]
  }
}

function asNumbers(values: unknown, size: number) {
  const list = Array.isArray(values) ? values.map((value) => Number(value) || 0) : []
  return Array.from({ length: size }, (_, index) => list[index] ?? 0)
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
  const root = await previewDeskRoot()
  const [lookup, user] = await Promise.all([
    supabase.from("businesses").select("id, currency, timezone").eq("slug", slug).maybeSingle(),
    supabase.auth.getClaims(),
  ])
  const row = lookup.data
  if (!row) return null
  const snapshot = await supabase.rpc("home_snapshot", {
    p_business_id: row.id,
    ...(locationId ? { p_location_id: locationId } : {}),
  })
  if (snapshot.error || !snapshot.data || typeof snapshot.data !== "object" || Array.isArray(snapshot.data)) {
    return null
  }
  const payload = snapshot.data as SnapshotPayload
  const saved = parseHomeWidgets(payload.widgets)
  const widgets = saved ?? defaultHomeWidgets
  const layoutSaved = Boolean(saved)
  const zone = payload.timezone || row.timezone || "Indian/Maldives"
  const now = zonedParts(Date.now(), zone)
  const today = now.day
  const monthStart = `${today.slice(0, 8)}01`
  const days = (payload.days ?? []).map(String)
  const placeRows = (payload.places ?? []).map((place) => ({ id: place.id, name: place.name }))
  const selected = payload.selected_location && placeRows.some((place) => place.id === payload.selected_location)
    ? payload.selected_location
    : null
  const stock = payload.stock ?? { low: 0, inTransit: 0, ready: 0, drafts: 0 }
  const floor = {
    open: Number(payload.floor?.open) || 0,
    closed: Number(payload.floor?.closed) || 0,
    locations: (payload.floor?.locations ?? []).map((place) => ({
      id: place.id,
      name: place.name,
      open: Boolean(place.open),
      register: place.register,
      registerId: place.registerId,
      since: place.openedAt ? clockInZone(place.openedAt, zone) : null,
      openHours: place.openedAt ? hoursOpen(place.openedAt) : null,
      revenue: Number(place.revenue) || 0,
      bills: Number(place.bills) || 0,
      yesterday: Number(place.yesterday) || 0,
    })),
  }
  const email = typeof user.data?.claims?.email === "string" ? user.data.claims.email : ""
  const greeting = greetingFor(now.hour, firstName(payload.display_name ?? "", email))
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
  const enabledKeys = payload.enabled_keys ?? []
  const base = {
    greeting,
    dateLine,
    currency: payload.currency || row.currency || "MVR",
    base: `${root}/${slug}`,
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

  if (!payload.has_sales) return emptySnapshot(base)

  const revenue = asNumbers(payload.revenue, days.length || 30)
  const billCounts = asNumbers(payload.counts, days.length || 30)
  const todayHours = asNumbers(payload.today_hours, 24)
  const yesterdayHours = asNumbers(payload.yesterday_hours, 24)
  const weekdayHours = asNumbers(payload.weekday_hours, 24)

  return {
    greeting,
    dateLine,
    currency: payload.currency || row.currency || "MVR",
    base: `${root}/${slug}`,
    businessId: row.id,
    widgets,
    layoutSaved,
    analyticsHref: `${root}/${slug}/analytics`,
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
      credit: Number(payload.credit) || 0,
      bills: billCounts[billCounts.length - 1] ?? 0,
      nowHour: now.hour,
      weekdayName: now.weekday,
      todayRunning: runningTotals(todayHours, now.hour),
      yesterdayRunning: runningTotals(yesterdayHours, null).map((value) => value ?? 0),
      weekdayRunning: runningTotals(weekdayHours, null).map((value) => value ?? 0),
    },
    month: {
      label: monthLabel,
      customers: Number(payload.month_customers) || 0,
      customersPrior: Number(payload.prior_customers) || 0,
      units: Number(payload.month_units) || 0,
      unitsPrior: Number(payload.prior_units) || 0,
      refunds: Number(payload.month_refunds) || 0,
      refundsPrior: Number(payload.prior_refunds) || 0,
      voids: Number(payload.month_voids) || 0,
      voidsPrior: Number(payload.prior_voids) || 0,
    },
    top: (payload.top ?? []).map((item) => ({
      name: item.name,
      revenue: Number(item.revenue) || 0,
      sold: Number(item.sold) || 0,
      trend: asNumbers(item.trend, days.length || 30),
    })),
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
