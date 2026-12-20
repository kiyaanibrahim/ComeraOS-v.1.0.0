"use client"

import { useCallback, useEffect, useId, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { ArrowRight, Briefcase, Building2Icon, ClipboardList, MoreHorizontal, X } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Label as ChartLabel, PolarRadiusAxis, RadialBar, RadialBarChart, XAxis, YAxis } from "recharts"

import { StatCard } from "@/components/analytics/stat-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { DashboardSkeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/sonner"
import { formatMoney, slugFromName } from "@/lib/businesses"
import { dayLabel, shiftDay, zonedParts } from "@/lib/home-analytics"
import { ensureRetailIndustry } from "@/lib/industries"
import { OrganizationRegister } from "@/components/organization-register"
import { OrganizationSettings } from "@/components/organization-settings"
import { pushIslandConfirm, pushIslandToast } from "@/lib/island-toast"
import { percentChange } from "@/lib/stat-series"
import { createClient } from "@/lib/supabase/client"

type BusinessRow = {
  id: string
  name: string
  slug: string
  industryId: string | null
  timezone: string
}

type OrganizationCard = {
  id: string
  name: string
  kind: string
  ownerId: string
  plan: string
  businesses: BusinessRow[]
}

function planName(plan: { name: string } | { name: string }[] | null) {
  if (!plan) return ""
  if (Array.isArray(plan)) return plan[0]?.name ?? ""
  return plan.name
}

type Place = {
  id: string
  business_id: string
  name: string
  kind: string
  is_active: boolean
}

const setupCardKey = "comera.setup-card-dismissed"

function readSetupDismissed() {
  try {
    return localStorage.getItem(setupCardKey) === "1"
  } catch {
    return false
  }
}

function writeSetupDismissed(dismissed: boolean) {
  try {
    if (dismissed) localStorage.setItem(setupCardKey, "1")
    else localStorage.removeItem(setupCardKey)
  } catch {
    // Storage can be blocked. The card still closes for this visit.
  }
}

function usePortfolioTransition() {
  const reduceMotion = useReducedMotion()
  return reduceMotion ? { duration: 0 } : { type: "spring" as const, bounce: 0.12, duration: 0.48 }
}

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`
}

type Member = {
  user_id: string
  business_id: string
}

function scopedOrganizations(organizations: OrganizationCard[], organizationId: string, businessId: string) {
  return organizations
    .filter((organization) => organizationId === "all" || organization.id === organizationId)
    .map((organization) => ({
      ...organization,
      businesses: organization.businesses.filter((business) => businessId === "all" || business.id === businessId),
    }))
    .filter((organization) => businessId === "all" || organization.businesses.length > 0)
}

type SetupStep = {
  label: string
  href: string
  done: boolean
}

function setupSteps(business: BusinessRow & { organizationId: string }, hasLocation: boolean, hasRegister: boolean, hasProduct: boolean): SetupStep[] {
  return [
    { label: "Create your business", href: `/app/${business.slug}`, done: true },
    { label: "Choose an industry", href: `/app?setup=${business.organizationId}`, done: business.industryId !== null },
    { label: "Add a location", href: `/app/${business.slug}/settings/locations`, done: hasLocation },
    { label: "Set up your register", href: `/app/${business.slug}/settings/registers`, done: hasRegister },
    { label: "Add your products", href: `/app/${business.slug}/products`, done: hasProduct },
  ]
}

function setupTarget(
  organizations: OrganizationCard[],
  places: Place[],
  registerIds: Set<string>,
  productIds: Set<string>,
) {
  const ranked = organizations.flatMap((organization) =>
    organization.businesses.map((business) => {
      const steps = setupSteps(
        { ...business, organizationId: organization.id },
        sellingPlaces(places, business.id).length > 0,
        registerIds.has(business.id),
        productIds.has(business.id),
      )
      return { business, organizationId: organization.id, steps, done: steps.filter((step) => step.done).length }
    }),
  )
  ranked.sort((left, right) => left.done - right.done || left.business.name.localeCompare(right.business.name))
  return ranked.find((item) => item.done < item.steps.length) ?? null
}

function sellingPlaces(places: Place[], businessId: string) {
  return places.filter((place) => place.business_id === businessId && (place.kind === "store" || place.kind === "site"))
}

function organizationSetupComplete(organization: OrganizationCard, places: Place[], registerIds: string[]) {
  const registers = new Set(registerIds)
  return organization.businesses.some((business) => {
    const locations = places.filter((place) => place.business_id === business.id)
    const hasStore = locations.some((place) => place.kind === "store" || place.kind === "site")
    const hasWarehouse = locations.some((place) => place.kind === "warehouse")
    return hasStore && hasWarehouse && registers.has(business.id)
  })
}

type CompletedSale = {
  id: string
  business_id: string
  location_id: string | null
  register_id: string | null
  total: number
  created_at: string
  customer_id: string | null
}

type SaleReturn = {
  business_id: string
  order_id: string
  amount: number
  created_at: string
}

type Period = "today" | "week" | "month"

const chartInk = "var(--foreground)"

function MetricSpark({ values, color, line = false }: { values: number[]; color: string; line?: boolean }) {
  const config = { value: { label: "Value", color } } satisfies ChartConfig
  const data = values.map((value, index) => ({ index, value }))
  const fillId = `spark-${useId().replace(/:/g, "")}`
  const low = Math.min(...values, 0)
  const high = Math.max(...values, 0)
  const span = high - low
  const pad = span > 0 ? span * 0.35 : Math.abs(high) * 0.12 || 1
  return (
    <ChartContainer config={config} className={line ? "aspect-auto h-6 w-full min-w-0 shrink" : "aspect-auto h-12 w-24 shrink-0"}>
      <AreaChart data={data} margin={line ? { top: 2, right: 1, left: 1, bottom: 2 } : { top: 4, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-value)" stopOpacity={0.45} />
            <stop offset="95%" stopColor="var(--color-value)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <YAxis hide domain={[low - pad, high + pad]} />
        <Area
          dataKey="value"
          type="monotone"
          fill={line ? "none" : `url(#${fillId})`}
          stroke="var(--color-value)"
          strokeWidth={line ? 1.5 : 2}
          dot={false}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  )
}

function periodCount(period: Period) {
  return period === "today" ? 1 : period === "week" ? 7 : 30
}

function periodWindow(period: Period, timeZone: string, now = Date.now()) {
  const count = periodCount(period)
  const today = zonedParts(now, timeZone).day
  return {
    start: shiftDay(today, 1 - count),
    end: today,
    priorStart: shiftDay(today, 1 - count * 2),
    priorEnd: shiftDay(today, -count),
  }
}

function dayInZone(createdAt: string, timeZone: string) {
  return zonedParts(createdAt, timeZone).day
}

function zoneMap(businesses: BusinessRow[]) {
  return new Map(businesses.map((business) => [business.id, business.timezone || "UTC"]))
}

function rowsInWindow<T extends { business_id: string; created_at: string }>(
  rows: T[],
  zones: Map<string, string>,
  period: Period,
  which: "current" | "prior",
) {
  return rows.filter((row) => {
    const zone = zones.get(row.business_id) || "UTC"
    const window = periodWindow(period, zone)
    const day = dayInZone(row.created_at, zone)
    const start = which === "current" ? window.start : window.priorStart
    const end = which === "current" ? window.end : window.priorEnd
    return day >= start && day <= end
  })
}

function rowsOnDay<T extends { business_id: string; created_at: string }>(
  rows: T[],
  day: string,
  zones: Map<string, string>,
) {
  return rows.filter((row) => dayInZone(row.created_at, zones.get(row.business_id) || "UTC") === day)
}

function chartDaysFor(businesses: BusinessRow[], period: Period) {
  const span: Period = period === "today" ? "week" : period
  const zones = businesses.length ? [...new Set(businesses.map((business) => business.timezone || "UTC"))] : ["UTC"]
  const keys = new Set<string>()
  for (const zone of zones) {
    const window = periodWindow(span, zone)
    for (let day = window.start; day <= window.end; day = shiftDay(day, 1)) keys.add(day)
  }
  return [...keys].sort().map((day) => ({ day, label: dayLabel(day) }))
}

function netAmount(sales: CompletedSale[], returns: SaleReturn[]) {
  const gross = sales.reduce((sum, sale) => sum + Number(sale.total), 0)
  const refunded = returns.reduce((sum, entry) => sum + Number(entry.amount), 0)
  return gross - refunded
}

async function eachPage<T>(
  load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const size = 1000
  const first = await load(0, size - 1)
  if (first.error) return { data: [] as T[], error: first.error }
  const head = first.data ?? []
  if (head.length < size) return { data: head, error: null }
  const second = await load(size, size * 2 - 1)
  if (second.error) return { data: head, error: second.error }
  const next = second.data ?? []
  const rows = head.concat(next)
  if (next.length < size) return { data: rows, error: null }
  const rest = await Promise.all([3, 4, 5, 6, 7, 8].map((page) => load((page - 1) * size, page * size - 1)))
  for (const batch of rest) {
    if (batch.error) return { data: rows, error: batch.error }
    const data = batch.data ?? []
    rows.push(...data)
    if (data.length < size) break
  }
  return { data: rows, error: null }
}

function totalSales(sales: CompletedSale[]) {
  return sales.reduce((sum, sale) => sum + Number(sale.total), 0)
}

function customerCount(sales: CompletedSale[]) {
  return new Set(sales.map((sale) => sale.customer_id).filter((id) => id !== null)).size
}

function localClock(options: Intl.DateTimeFormatOptions) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: zone })
}

function localDateLabel() {
  const parts = localClock({ weekday: "short", month: "short", day: "numeric" }).formatToParts(new Date())
  const weekday = parts.find((part) => part.type === "weekday")?.value ?? ""
  const month = parts.find((part) => part.type === "month")?.value ?? ""
  const day = parts.find((part) => part.type === "day")?.value ?? ""
  return `${weekday}, ${month} ${day}`.toUpperCase()
}

function greeting(displayName: string) {
  const hour = Number(localClock({ hour: "numeric", hourCycle: "h23" }).format(new Date()))
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
  const name = displayName.trim()
  return name ? `${hello}, ${name}` : hello
}

function locationSpark(
  sales: CompletedSale[],
  returns: SaleReturn[],
  orderLocation: Map<string, string | null>,
  locationId: string,
  period: Period,
  timeZone: string,
) {
  const days = chartDaysFor([{ id: "", name: "", slug: "", industryId: null, timezone: timeZone }], period)
  return days.map((day) =>
    netAmount(
      sales.filter((sale) => sale.location_id === locationId && dayInZone(sale.created_at, timeZone) === day.day),
      returns.filter(
        (entry) => orderLocation.get(entry.order_id) === locationId && dayInZone(entry.created_at, timeZone) === day.day,
      ),
    ),
  )
}

const registerOverdueMs = 18 * 60 * 60 * 1000

function registerTag(openedAt: string | undefined) {
  if (!openedAt) return { label: "Closed", variant: "secondary" as const }
  if (Date.now() - Date.parse(openedAt) >= registerOverdueMs) return { label: "Overdue", variant: "warning" as const }
  return { label: "Open", variant: "positive" as const }
}

function BusinessSnapshot({
  business,
  places,
  sales,
  returns,
  period,
  registerOpened,
}: {
  business: BusinessRow
  places: Place[]
  sales: CompletedSale[]
  returns: SaleReturn[]
  period: Period
  registerOpened: Record<string, string>
}) {
  const locations = sellingPlaces(places, business.id)
  const zones = zoneMap([business])
  const businessSales = sales.filter((sale) => sale.business_id === business.id)
  const businessReturns = returns.filter((entry) => entry.business_id === business.id)
  const orderLocation = new Map(businessSales.map((sale) => [sale.id, sale.location_id]))
  const windowSales = rowsInWindow(businessSales, zones, period, "current")
  const windowReturns = rowsInWindow(businessReturns, zones, period, "current")
  const tiles = [
    { label: "Sales", value: formatMoney(netAmount(windowSales, windowReturns)) },
    { label: "Orders", value: String(windowSales.length) },
    { label: "Customers", value: String(customerCount(windowSales)) },
  ]
  const transition = usePortfolioTransition()
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={transition}
    >
      <Card size="sm" className="gap-0 bg-muted/30">
        <div className="relative px-(--card-spacing) pb-(--card-spacing)">
          <Link
            href={`/app/${business.slug}`}
            aria-label={`Open ${business.name}`}
            style={{ top: "calc(var(--card-spacing) * -1)" }}
            className="absolute inset-x-0 bottom-0 rounded-t-xl outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="pointer-events-none relative flex flex-wrap items-center justify-between gap-x-3 gap-y-3">
            <div>
              <div className="flex items-center gap-1">
                <p className="text-base font-medium">{business.name}</p>
                <div className="pointer-events-auto">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`${business.name} actions`} />}
                    >
                      <MoreHorizontal />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-max! whitespace-nowrap">
                      <DropdownMenuItem render={<Link href={`/app/${business.slug}/settings`} />}>
                        Business settings
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">{countLabel(locations.length, "location", "locations")}</p>
            </div>
            <div className="flex shrink-0 items-stretch">
              {tiles.map((tile) => (
                <div key={tile.label} className="flex w-24 flex-col justify-center border-l border-foreground/10 px-3">
                  <p className="text-xs text-muted-foreground">{tile.label}</p>
                  <p className="text-sm font-medium tabular-nums">{tile.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="border-t border-foreground/10 px-(--card-spacing) pt-(--card-spacing)">
          {locations.length === 0 ? (
            <p className="text-sm text-muted-foreground">No locations yet.</p>
          ) : (
            <div className="flex flex-col">
              <div
                className="grid items-center gap-x-2 pb-2 text-xs text-muted-foreground"
                style={{ gridTemplateColumns: "minmax(0, 1fr) 5.75rem 4.5rem 5.5rem" }}
              >
                <span>Store</span>
                <span className="text-center">Register</span>
                <span>Sales</span>
                <span />
              </div>
              {locations.map((place) => {
                const placeSales = windowSales.filter((sale) => sale.location_id === place.id)
                const placeReturns = windowReturns.filter((entry) => orderLocation.get(entry.order_id) === place.id)
                const tag = registerTag(registerOpened[place.id])
                return (
                  <div
                    key={place.id}
                    className="grid items-center gap-x-2 border-t border-foreground/10 py-2"
                    style={{ gridTemplateColumns: "minmax(0, 1fr) 5.75rem 4.5rem 5.5rem" }}
                  >
                    <span className="truncate text-sm font-medium">{place.name}</span>
                    <span className="flex justify-center">
                      <Badge variant={tag.variant}>{tag.label}</Badge>
                    </span>
                    <span className="text-sm tabular-nums">{formatMoney(netAmount(placeSales, placeReturns))}</span>
                    <MetricSpark
                      line
                      values={locationSpark(businessSales, businessReturns, orderLocation, place.id, period, business.timezone || "UTC")}
                      color={chartInk}
                    />
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Card>
    </motion.li>
  )
}

function PortfolioSummary({
  ready,
  displayName,
  organizations,
  sales,
  returns,
  places,
  members,
  registerIds,
  productIds,
  period,
  onPeriod,
  organizationId,
  businessId,
  onOrganization,
  onBusiness,
  onContinueSetup,
}: {
  ready: boolean
  displayName: string
  organizations: OrganizationCard[]
  sales: CompletedSale[]
  returns: SaleReturn[]
  places: Place[]
  members: Member[]
  registerIds: string[]
  productIds: string[]
  period: Period
  onPeriod: (period: Period) => void
  organizationId: string
  businessId: string
  onOrganization: (organizationId: string) => void
  onBusiness: (businessId: string) => void
  onContinueSetup: (organizationId: string) => void
}) {
  const transition = usePortfolioTransition()
  const [setupDismissed, setSetupDismissed] = useState(false)
  useEffect(() => {
    setSetupDismissed(readSetupDismissed())
  }, [])

  if (!ready) return <DashboardSkeleton />

  const listedOrganizations = scopedOrganizations(organizations, organizationId, businessId)
  const listedBusinesses = listedOrganizations.flatMap((organization) => organization.businesses)
  const listedIds = new Set(listedBusinesses.map((business) => business.id))
  const zones = zoneMap(listedBusinesses)
  const listedSales = sales.filter((sale) => listedIds.has(sale.business_id))
  const listedReturns = returns.filter((entry) => listedIds.has(entry.business_id))
  const orderLocation = new Map(listedSales.map((sale) => [sale.id, sale.location_id]))
  const listedPlaces = places.filter((place) => listedIds.has(place.business_id))
  const staffCount = new Set(members.filter((member) => listedIds.has(member.business_id)).map((member) => member.user_id)).size
  const empty = organizations.length === 0
  const businessCount = listedOrganizations.reduce((sum, organization) => sum + organization.businesses.length, 0)
  const locationCount = listedPlaces.filter((place) => place.kind === "store" || place.kind === "site").length
  const overview = [
    { label: "Organizations", value: listedOrganizations.length },
    { label: "Businesses", value: businessCount },
    { label: "Locations", value: locationCount },
    { label: "Staff", value: staffCount },
  ]
  const windowSales = rowsInWindow(listedSales, zones, period, "current")
  const windowReturns = rowsInWindow(listedReturns, zones, period, "current")
  const earlierSales = rowsInWindow(listedSales, zones, period, "prior")
  const earlierReturns = rowsInWindow(listedReturns, zones, period, "prior")
  const windowNet = netAmount(windowSales, windowReturns)
  const earlierNet = netAmount(earlierSales, earlierReturns)
  const customers = customerCount(windowSales)
  const average = (rows: CompletedSale[]) => (rows.length === 0 ? 0 : totalSales(rows) / rows.length)
  const chartDays = chartDaysFor(listedBusinesses, period)
  const salesOnDay = (day: string) => rowsOnDay(listedSales, day, zones)
  const returnsOnDay = (day: string) => rowsOnDay(listedReturns, day, zones)
  const daily = (pick: (rows: CompletedSale[]) => number) => chartDays.map((day) => pick(salesOnDay(day.day)))
  const companies = listedOrganizations.map((organization, index) => ({
    key: `c${index}`,
    name: organization.name,
    fill: chartInk,
    ids: new Set(organization.businesses.map((business) => business.id)),
  }))
  const companyConfig = Object.fromEntries(
    companies.map((company) => [company.key, { label: company.name, color: company.fill }]),
  ) satisfies ChartConfig
  const chartDaySet = new Set(chartDays.map((day) => day.day))
  const chartSales = listedSales.filter((sale) => chartDaySet.has(dayInZone(sale.created_at, zones.get(sale.business_id) || "UTC")))
  const chartReturns = listedReturns.filter((entry) => chartDaySet.has(dayInZone(entry.created_at, zones.get(entry.business_id) || "UTC")))
  const companyNet = (saleRows: CompletedSale[], returnRows: SaleReturn[], ids: Set<string>) =>
    netAmount(
      saleRows.filter((sale) => ids.has(sale.business_id)),
      returnRows.filter((entry) => ids.has(entry.business_id)),
    )
  const comparison = companies
    .map((company) => ({ ...company, sales: companyNet(chartSales, chartReturns, company.ids) }))
    .filter((company) => company.sales > 0)
    .sort((left, right) => right.sales - left.sales)
  const selectedBusiness = businessId === "all"
    ? null
    : listedOrganizations.flatMap((organization) => organization.businesses).find((business) => business.id === businessId) ?? null
  const radialSlices = selectedBusiness
    ? sellingPlaces(listedPlaces, selectedBusiness.id).map((place, index) => ({
        key: `l${index}`,
        name: place.name,
        sales: netAmount(
          chartSales.filter((sale) => sale.location_id === place.id),
          chartReturns.filter((entry) => orderLocation.get(entry.order_id) === place.id),
        ),
      }))
    : comparison.map((company) => ({ key: company.key, name: company.name, sales: company.sales }))
  const radialTotal = radialSlices.reduce((sum, slice) => sum + slice.sales, 0)
  const stacked = comparison.length === 0 ? [] : comparison
  const bars = chartDays.map((day) => {
    const daySales = salesOnDay(day.day)
    const dayReturns = returnsOnDay(day.day)
    const row: Record<string, string | number> = { label: day.label }
    for (const company of stacked) row[company.key] = companyNet(daySales, dayReturns, company.ids)
    return row
  })
  const chartSpan = period === "today" ? "The last 7 days, every company you own." : "Each day in this period, every company you own."
  const metrics = [
    {
      label: "Sales",
      value: formatMoney(windowNet),
      delta: percentChange(windowNet, earlierNet),
      spark: chartDays.map((day) => netAmount(salesOnDay(day.day), returnsOnDay(day.day))),
    },
    {
      label: "Orders",
      value: String(windowSales.length),
      delta: percentChange(windowSales.length, earlierSales.length),
      spark: daily((rows) => rows.length),
    },
    {
      label: "Customers",
      value: String(customers),
      delta: percentChange(customers, customerCount(earlierSales)),
      spark: daily(customerCount),
    },
    {
      label: "Average order",
      value: formatMoney(average(windowSales)),
      delta: percentChange(average(windowSales), average(earlierSales)),
      spark: daily(average),
    },
  ]
  const businessChoices = organizationId === "all"
    ? organizations.flatMap((organization) => organization.businesses)
    : (organizations.find((organization) => organization.id === organizationId)?.businesses ?? [])
  const setupOffer = setupTarget(listedOrganizations, listedPlaces, new Set(registerIds), new Set(productIds))
  const setup = setupDismissed ? null : setupOffer
  const setupPercent = setup ? Math.round((setup.done / setup.steps.length) * 100) : 0
  const setupNext = setup?.steps.find((step) => !step.done) ?? null

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{localDateLabel()}</p>
          <h1 className="font-heading text-4xl font-medium tracking-tight">{greeting(displayName)}</h1>
          <p className="text-sm text-muted-foreground">
            {empty ? "There is nothing to report yet." : "Here's how your companies are doing."}
          </p>
        </div>
        {empty ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <AnimatePresence initial={false}>
              {setupDismissed && setupOffer ? (
                <motion.div
                  key="restore-setup"
                  className="relative"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={transition}
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Show unfinished setup"
                    onClick={() => {
                      writeSetupDismissed(false)
                      setSetupDismissed(false)
                    }}
                  >
                    <ClipboardList />
                  </Button>
                  <span className="absolute top-1 right-1 size-2 rounded-full bg-destructive ring-2 ring-background" />
                </motion.div>
              ) : null}
            </AnimatePresence>
            <Select
              value={organizationId}
              items={{ all: "All organizations", ...Object.fromEntries(organizations.map((organization) => [organization.id, organization.name])) }}
              onValueChange={(value) => onOrganization(value ?? "all")}
            >
              <SelectTrigger aria-label="Organization">
                <Building2Icon />
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">All organizations</SelectItem>
                {organizations.map((organization) => (
                  <SelectItem key={organization.id} value={organization.id}>{organization.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={businessId}
              items={{ all: "All businesses", ...Object.fromEntries(businessChoices.map((business) => [business.id, business.name])) }}
              onValueChange={(value) => onBusiness(value ?? "all")}
            >
              <SelectTrigger aria-label="Business">
                <Briefcase />
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">All businesses</SelectItem>
                {businessChoices.map((business) => (
                  <SelectItem key={business.id} value={business.id}>{business.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Tabs
              value={period}
              onValueChange={(value) => {
                if (value === "today" || value === "week" || value === "month") onPeriod(value)
              }}
            >
              <TabsList>
                <TabsTrigger value="today">Today</TabsTrigger>
                <TabsTrigger value="week">Week</TabsTrigger>
                <TabsTrigger value="month">Month</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        )}
      </div>
      <motion.div layout className="flex flex-col gap-4" transition={transition}>
      <AnimatePresence initial={false}>
      {setup && setupNext ? (
        <motion.div
          key="setup-card"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={transition}
          style={{ overflow: "hidden" }}
        >
        <Card className="relative py-8" style={{ marginBottom: "2rem" }}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute top-3 right-3"
            aria-label="Dismiss setup"
            onClick={() => {
              writeSetupDismissed(true)
              setSetupDismissed(true)
            }}
          >
            <X />
          </Button>
          <div className="flex flex-col gap-6 px-(--card-spacing) pr-12 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-foreground/10 text-foreground">
                <ClipboardList className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">Finish setting up your business</p>
                <p className="text-sm text-muted-foreground">
                  {setup.business.name} · {setup.done} of {setup.steps.length} steps completed
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-foreground" style={{ width: `${setupPercent}%` }} />
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">{setupPercent}%</span>
                </div>
              </div>
            </div>
            <ul className="flex flex-col gap-3">
              {setup.steps.filter((step) => !step.done).map((step) => (
                <li key={step.label}>
                  <Link href={step.href} className="flex items-center gap-2 text-sm hover:text-foreground">
                    <span className="size-4 shrink-0 rounded-full border border-muted-foreground/40" />
                    {step.label}
                  </Link>
                </li>
              ))}
            </ul>
            <Button
              className="rounded-full bg-foreground text-background hover:bg-foreground/90"
              onClick={() => onContinueSetup(setup.organizationId)}
            >
              Continue setup
              <ArrowRight />
            </Button>
          </div>
        </Card>
        </motion.div>
      ) : null}
      </AnimatePresence>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {overview.map((item) => (
          <Card key={item.label}>
            <CardHeader>
              <CardDescription>{item.label}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{item.value}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
      {empty ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map((metric) => (
              <StatCard
                key={metric.label}
                label={metric.label}
                value={metric.value}
                delta={metric.delta}
                color={chartInk}
                chart={{ kind: "area", values: metric.spark }}
              />
            ))}
          </div>
          <div className="grid items-stretch gap-4 lg:grid-cols-3">
            <Card className="h-full lg:col-span-2">
              <CardHeader>
                <CardTitle>Sales</CardTitle>
                <CardDescription>{chartSpan}</CardDescription>
              </CardHeader>
              <CardContent className="flex min-h-0 flex-1 flex-col">
                {stacked.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No completed sales in this period.</p>
                ) : (
                  <ChartContainer config={companyConfig} className="aspect-auto h-full min-h-56 w-full flex-1">
                    <BarChart data={bars} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} barCategoryGap="28%">
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={12}
                        height={32}
                        minTickGap={24}
                        interval="equidistantPreserveStart"
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tickMargin={4}
                        width={56}
                        allowDecimals={false}
                        tickFormatter={(value) => formatMoney(Number(value))}
                      />
                      <ChartTooltip content={<ChartTooltipContent formatter={(value) => formatMoney(Number(value))} />} />
                      <ChartLegend content={<ChartLegendContent />} />
                      {stacked.map((company, index) => (
                        <Bar
                          key={company.key}
                          dataKey={company.key}
                          stackId="sales"
                          fill={`var(--color-${company.key})`}
                          radius={index === stacked.length - 1 ? [4, 4, 0, 0] : 0}
                        />
                      ))}
                    </BarChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>
            <Card className="h-full">
              <CardHeader>
                <CardTitle>{selectedBusiness ? "By location" : "By company"}</CardTitle>
                <CardDescription>
                  {selectedBusiness ? "Completed sales for each location." : "Completed sales for each organization."}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex min-h-0 flex-1 flex-col">
                {radialSlices.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {selectedBusiness ? "No locations yet." : "No completed sales in this period."}
                  </p>
                ) : (
                  <div className="flex h-full min-h-0 w-full flex-1 flex-col gap-4">
                    <ChartContainer
                      config={{
                        sales: { label: "Sales" },
                        ...Object.fromEntries(radialSlices.map((slice) => [slice.key, { label: slice.name, color: chartInk }])),
                      }}
                      className="mx-auto aspect-square h-full max-h-56 min-h-40 w-full flex-1"
                    >
                      <RadialBarChart
                        data={radialSlices.map((slice) => ({ key: slice.key, sales: slice.sales, fill: chartInk }))}
                        startAngle={90}
                        endAngle={-270}
                        innerRadius="64%"
                        outerRadius="92%"
                      >
                        <ChartTooltip
                          cursor={false}
                          content={<ChartTooltipContent hideLabel nameKey="key" formatter={(value) => formatMoney(Number(value))} />}
                        />
                        <PolarRadiusAxis tick={false} tickLine={false} axisLine={false}>
                          <ChartLabel
                            content={({ viewBox }) => {
                              if (!viewBox || !("cx" in viewBox) || !("cy" in viewBox)) return null
                              return (
                                <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                                  <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-lg font-medium">
                                    {formatMoney(radialTotal)}
                                  </tspan>
                                  {radialSlices.length === 1 ? (
                                    <tspan x={viewBox.cx} y={(viewBox.cy ?? 0) + 18} className="fill-muted-foreground text-xs">
                                      {radialSlices[0].name}
                                    </tspan>
                                  ) : null}
                                </text>
                              )
                            }}
                          />
                        </PolarRadiusAxis>
                        <RadialBar dataKey="sales" background cornerRadius={8} />
                      </RadialBarChart>
                    </ChartContainer>
                    {selectedBusiness && radialSlices.length > 1 ? (
                      <ul className="mt-auto flex w-full flex-col gap-2 text-sm">
                        {radialSlices.map((slice) => (
                          <li key={slice.key} className="flex items-center justify-between gap-3">
                            <span className="truncate">{slice.name}</span>
                            <span className="shrink-0 tabular-nums">{formatMoney(slice.sales)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
      </motion.div>
    </section>
  )
}

export function BusinessPortfolio({ initialSetupId = null }: { initialSetupId?: string | null }) {
  const transition = usePortfolioTransition()
  const router = useRouter()
  const [organizations, setOrganizations] = useState<OrganizationCard[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [addingKind, setAddingKind] = useState<"company" | "personal">("company")
  const [settingsId, setSettingsId] = useState<string | null>(initialSetupId)
  const [settingsWelcome, setSettingsWelcome] = useState(false)
  const [settingsGuided, setSettingsGuided] = useState(false)
  const [businessFor, setBusinessFor] = useState<OrganizationCard | null>(null)
  const [name, setName] = useState("")
  const [pending, setPending] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [displayName, setDisplayName] = useState("")
  const [completedSales, setCompletedSales] = useState<CompletedSale[]>([])
  const [saleReturns, setSaleReturns] = useState<SaleReturn[]>([])
  const [places, setPlaces] = useState<Place[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [registerIds, setRegisterIds] = useState<string[]>([])
  const [registerOpened, setRegisterOpened] = useState<Record<string, string>>({})
  const [productIds, setProductIds] = useState<string[]>([])
  const [period, setPeriod] = useState<Period>("today")
  const [organizationId, setOrganizationId] = useState("all")
  const [businessId, setBusinessId] = useState("all")

  const load = useCallback(async () => {
    const supabase = createClient()
    const { data: auth } = await supabase.auth.getUser()
    const signedIn = auth.user?.id ?? null
    setUserId(signedIn)
    const [organizationResult, profileResult] = await Promise.all([
      supabase.from("organizations").select("id, name, kind, owner_id, plans(name)").order("name"),
      signedIn
        ? supabase.from("profiles").select("display_name").eq("id", signedIn).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    setDisplayName(profileResult.data?.display_name?.trim() ?? "")
    const { data: organizationRows, error } = organizationResult
    if (error || !organizationRows) {
      setOrganizations([])
      setCompletedSales([])
      setSaleReturns([])
      setPlaces([])
      setMembers([])
      setRegisterIds([])
      setRegisterOpened({})
      setProductIds([])
      setReady(true)
      const text = error?.message ?? "Couldn't load organizations."
      setLoadError(text)
      toast.error(text)
      return
    }
    setLoadError(null)
    const organizationIds = organizationRows.map((row) => row.id)
    if (organizationIds.length === 0) {
      setOrganizations([])
      setCompletedSales([])
      setSaleReturns([])
      setPlaces([])
      setMembers([])
      setRegisterIds([])
      setRegisterOpened({})
      setProductIds([])
      setReady(true)
      return
    }
    const { data: businessRows, error: businessError } = await supabase
      .from("businesses")
      .select("id, name, slug, organization_id, industry_id, timezone")
      .in("organization_id", organizationIds)
      .order("name")
    if (businessError) {
      setReady(true)
      setLoadError(businessError.message)
      toast.error(businessError.message)
      return
    }
    const businesses = businessRows ?? []
    const businessIds = businesses.map((row) => row.id)
    const since = new Date(Date.now() - 70 * 24 * 60 * 60 * 1000).toISOString()
    const [salesOrders, returnRows, locationRows, memberRows, registerRows, productRows, sessionRows] = await Promise.all([
      businessIds.length === 0
        ? Promise.resolve({ data: [] as CompletedSale[], error: null })
        : eachPage<CompletedSale>((from, to) =>
            supabase
              .from("orders")
              .select("id, business_id, location_id, register_id, total, created_at, customer_id")
              .in("business_id", businessIds)
              .eq("status", "completed")
              .gte("created_at", since)
              .order("created_at", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to),
          ),
      businessIds.length === 0
        ? Promise.resolve({ data: [] as SaleReturn[], error: null })
        : eachPage<SaleReturn>((from, to) =>
            supabase
              .from("sale_returns")
              .select("business_id, order_id, amount, created_at")
              .in("business_id", businessIds)
              .gte("created_at", since)
              .order("created_at", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to),
          ),
      businessIds.length === 0
        ? Promise.resolve({ data: [] as Place[] })
        : supabase
            .from("locations")
            .select("id, business_id, name, kind, is_active")
            .in("business_id", businessIds)
            .order("name"),
      businessIds.length === 0
        ? Promise.resolve({ data: [] as Member[] })
        : supabase.from("business_members").select("user_id, business_id").in("business_id", businessIds),
      businessIds.length === 0
        ? Promise.resolve({ data: [] as { id: string; business_id: string; location_id: string }[] })
        : supabase.from("registers").select("id, business_id, location_id").in("business_id", businessIds),
      businessIds.length === 0
        ? Promise.resolve({ data: [] as { business_id: string }[] })
        : supabase.from("products").select("business_id").in("business_id", businessIds),
      businessIds.length === 0
        ? Promise.resolve({ data: [] as { register_id: string; opened_at: string }[] })
        : supabase.from("register_sessions").select("register_id, opened_at").in("business_id", businessIds).eq("status", "open"),
    ])
    if (salesOrders.error || returnRows.error) {
      const text = salesOrders.error?.message ?? returnRows.error?.message ?? "Couldn't load sales."
      setReady(true)
      setLoadError(text)
      toast.error(text)
      return
    }
    const salesRows = salesOrders.data ?? []
    const locationList = locationRows.data ?? []
    setCompletedSales(salesRows)
    setSaleReturns(returnRows.data ?? [])
    setPlaces(locationList)
    setMembers(memberRows.data ?? [])
    const registers = registerRows.data ?? []
    setRegisterIds([...new Set(registers.map((row) => row.business_id))])
    const openedByRegister = new Map((sessionRows.data ?? []).map((row) => [row.register_id, row.opened_at]))
    const openedByLocation: Record<string, string> = {}
    for (const register of registers) {
      const openedAt = openedByRegister.get(register.id)
      if (!openedAt) continue
      const current = openedByLocation[register.location_id]
      if (!current || openedAt < current) openedByLocation[register.location_id] = openedAt
    }
    setRegisterOpened(openedByLocation)
    setProductIds([...(new Set((productRows.data ?? []).map((row) => row.business_id)))])
    const next = organizationRows.map((organization) => {
      const owned = businesses.filter((business) => business.organization_id === organization.id)
      return {
        id: organization.id,
        name: organization.name,
        kind: organization.kind,
        ownerId: organization.owner_id,
        plan: planName(organization.plans),
        businesses: owned.map((business) => ({
          id: business.id,
          name: business.name,
          slug: business.slug,
          industryId: business.industry_id,
          timezone: business.timezone || "UTC",
        })),
      }
    })
    setOrganizations(next)
    setReady(true)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function closeDialog() {
    setAdding(false)
    setBusinessFor(null)
    setName("")
  }

  function askDelete(organization: OrganizationCard) {
    const title = organization.name
    const consequence = organization.businesses.length > 0
      ? `${title} and its businesses will be deleted for good.`
      : `${title} will be deleted for good.`
    pushIslandConfirm(`Delete ${title}?`, () => {
      pushIslandConfirm(
        consequence,
        () => void removeOrganization(organization.id, title),
        { label: "Delete forever", destructive: true },
      )
    }, { label: "Continue" })
  }

  async function removeOrganization(id: string, title: string) {
    const supabase = createClient()
    const { error } = await supabase.rpc("delete_organization", { p_organization_id: id })
    if (error) {
      pushIslandToast(error.message, "error")
      return
    }
    pushIslandToast(`${title} deleted.`, "success")
    await load()
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    const supabase = createClient()
    const { data: auth } = await supabase.auth.getUser()
    const user = auth.user
    if (!user) {
      toast.error("Sign in before making changes.")
      return
    }
    setPending(true)
    if (businessFor) {
      const message = await insertBusiness(supabase, user.id, businessFor.id, trimmed)
      setPending(false)
      if (message) {
        toast.error(message)
        return
      }
      closeDialog()
      toast.success("Business added.")
      await load()
    }
  }

  async function insertBusiness(
    supabase: ReturnType<typeof createClient>,
    ownerId: string,
    organizationId: string,
    businessName: string,
  ) {
    const retail = await ensureRetailIndustry(supabase, organizationId)
    if (!retail.id) return retail.error ?? "Couldn't save the retail industry."
    const base = slugFromName(businessName)
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const slug = attempt === 0 ? base : `${base}-${attempt + 1}`
      const { error } = await supabase.from("businesses").insert({
        name: businessName,
        slug,
        owner_id: ownerId,
        organization_id: organizationId,
        industry_id: retail.id,
      })
      if (!error) return null
      if (error.code !== "23505") return error.message
    }
    return "That name is already in use."
  }

  const visibleOrganizations = scopedOrganizations(organizations, organizationId, businessId)

  function organizationCard(organization: OrganizationCard) {
    const owns = userId === organization.ownerId
    const setupComplete = organizationSetupComplete(organization, places, registerIds)
    const locationTotal = organization.businesses.reduce(
      (sum, business) => sum + sellingPlaces(places, business.id).length,
      0,
    )
    return (
      <motion.div
        key={organization.id}
        layout
        className="h-full"
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={transition}
      >
        <Card className="h-full">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Building2Icon className="size-4" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="truncate">{organization.name}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {organization.kind === "personal" ? "Independent business · " : ""}
                    {countLabel(organization.businesses.length, "business", "businesses")}
                    {" · "}
                    {countLabel(locationTotal, "location", "locations")}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {organization.plan ? <Badge variant="secondary">{organization.plan}</Badge> : null}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`${organization.name} actions`} />}
                  >
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-max! whitespace-nowrap">
                    <DropdownMenuItem
                      onClick={() => {
                        setSettingsWelcome(false)
                        setSettingsGuided(false)
                        setSettingsId(organization.id)
                      }}
                    >
                      Organization settings
                    </DropdownMenuItem>
                    {owns ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => askDelete(organization)}>
                          Delete organization
                        </DropdownMenuItem>
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {!setupComplete && organization.businesses.length === 0 ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-muted-foreground">No businesses yet.</p>
                {owns ? (
                  <Button
                    type="button"
                    onClick={() => {
                      setSettingsWelcome(false)
                      setSettingsGuided(true)
                      setSettingsId(organization.id)
                    }}
                  >
                    Continue setup
                  </Button>
                ) : null}
              </div>
            ) : organization.businesses.length === 0 ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-muted-foreground">No businesses yet.</p>
                {owns ? (
                  <Button
                    type="button"
                    onClick={() => {
                      setName("")
                      setBusinessFor(organization)
                    }}
                  >
                    Add business
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {!setupComplete && owns ? (
                  <Button
                    type="button"
                    className="self-start"
                    onClick={() => {
                      setSettingsWelcome(false)
                      setSettingsGuided(true)
                      setSettingsId(organization.id)
                    }}
                  >
                    Continue setup
                  </Button>
                ) : null}
              <ul className="flex flex-col gap-4">
                <AnimatePresence initial={false} mode="popLayout">
                  {organization.businesses.map((business) => (
                    <BusinessSnapshot
                      key={business.id}
                      business={business}
                      places={places}
                      sales={completedSales}
                      returns={saleReturns}
                      period={period}
                      registerOpened={registerOpened}
                    />
                  ))}
                </AnimatePresence>
              </ul>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>
    )
  }

  function addCard(kind: "company" | "personal") {
    const company = kind === "company"
    return (
      <motion.div
        layout
        transition={transition}
        role="button"
        tabIndex={0}
        className="rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={() => {
          setAddingKind(kind)
          setAdding(true)
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            setAddingKind(kind)
            setAdding(true)
          }
        }}
      >
        <Empty className="h-full border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              {company ? <Building2Icon /> : <Briefcase />}
            </EmptyMedia>
            <EmptyTitle>{company ? "Add an organization" : "Add an independent business"}</EmptyTitle>
            <EmptyDescription>
              {company
                ? "Set up an incorporated company with one or more businesses operating under it."
                : "Set up a business that operates without an incorporated company."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button" tabIndex={-1}>
              {company ? "Add organization" : "Add independent business"}
            </Button>
          </EmptyContent>
        </Empty>
      </motion.div>
    )
  }

  return (
    <>
      <div className="flex w-full flex-col gap-10 pb-10">
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}
      <PortfolioSummary
        ready={ready}
        displayName={displayName}
        organizations={organizations}
        sales={completedSales}
        returns={saleReturns}
        places={places}
        members={members}
        registerIds={registerIds}
        productIds={productIds}
        period={period}
        onPeriod={setPeriod}
        organizationId={organizationId}
        businessId={businessId}
        onOrganization={(value) => {
          setOrganizationId(value)
          if (value === "all") {
            setBusinessId("all")
            return
          }
          const organization = organizations.find((item) => item.id === value)
          if (!organization?.businesses.some((business) => business.id === businessId)) setBusinessId("all")
        }}
        onBusiness={(value) => {
          setBusinessId(value)
          if (value === "all") return
          const owner = organizations.find((organization) => organization.businesses.some((business) => business.id === value))
          if (owner) setOrganizationId(owner.id)
        }}
        onContinueSetup={(organizationId) => {
          setSettingsWelcome(false)
          setSettingsGuided(true)
          setSettingsId(organizationId)
        }}
      />
      <div className="grid items-start gap-10 lg:grid-cols-2">
      <section className="flex flex-col gap-4">
        <h2 className="font-heading text-lg font-medium tracking-tight">Your organizations</h2>
        <div className="grid items-start gap-4">
          <AnimatePresence initial={false} mode="popLayout">
            {visibleOrganizations.filter((organization) => organization.kind === "company").map((organization) => organizationCard(organization))}
          </AnimatePresence>
          {addCard("company")}
        </div>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="font-heading text-lg font-medium tracking-tight">Your businesses</h2>
        <div className="grid items-start gap-4">
          <AnimatePresence initial={false} mode="popLayout">
            {visibleOrganizations.filter((organization) => organization.kind === "personal").map((organization) => organizationCard(organization))}
          </AnimatePresence>
          {addCard("personal")}
        </div>
      </section>
      </div>
      </div>
      <OrganizationRegister
        open={adding && businessFor === null}
        initialKind={addingKind}
        onOpenChange={(open) => {
          if (!open) setAdding(false)
        }}
        onCreated={(organizationId) => {
          toast.success("Organization added.")
          setAdding(false)
          setSettingsWelcome(true)
          setSettingsGuided(true)
          setSettingsId(organizationId)
          void load()
        }}
      />
      <OrganizationSettings
        organizationId={settingsId}
        open={settingsId !== null}
        welcome={settingsWelcome}
        guided={settingsGuided}
        onOpenChange={(open) => {
          if (open) return
          setSettingsId(null)
          setSettingsWelcome(false)
          setSettingsGuided(false)
          if (initialSetupId) router.replace("/app")
          void load()
        }}
      />
      <Dialog open={businessFor !== null} onOpenChange={(open) => { if (!open) closeDialog() }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a business</DialogTitle>
            <DialogDescription>
              {`This business operates under ${businessFor?.name ?? "the organization"}. Locations and registers are added in Business settings.`}
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="portfolio-name">Business name</Label>
              <Input id="portfolio-name" value={name} required autoFocus onValueChange={setName} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={pending || name.trim() === ""}>
                {pending ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
