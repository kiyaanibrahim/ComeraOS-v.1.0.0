"use client"

import { useEffect, useMemo, useState } from "react"
import { Clock, MapPin, XIcon } from "lucide-react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { StatusBadge } from "@/components/status-badge"
import { adjustmentTypes } from "@/components/inventory/adjustment-sheet"
import { EditProductSheet } from "@/components/inventory/edit-product-sheet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { FormSkeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/sonner"
import { money, quantity, statusLabel } from "@/lib/flow/format"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { dayInZone, formatInZone } from "@/lib/zoned-time"

export type StockPanelRow = {
  id: string
  product: string
  sku: string
  barcode: string | null
  location: string
  locationId: string | null
  productId: string
  onHand: number
  reorder: number
  cost: number
  price: number
  companyCount: number
}

type Movement = {
  id: string
  location_id: string
  quantity: number
  reason: string
  reference: string | null
  created_at: string
  created_by: string | null
  newCount: number
}

type TransferHistory = {
  id: string
  number: string
  outlet: string
  moved: number
  newCount: number | null
  at: string
  actor: string | null
}

type CountHistory = {
  id: string
  number: string
  status: string
  location: string
  change: number | null
  newCount: number | null
  at: string
  actor: string | null
}

type AdjustmentHistory = {
  id: string
  type: string
  reason: string
  change: number
  newCount: number | null
  at: string
  actor: string | null
}

type Loaded = {
  brand: string | null
  category: string | null
  supplier: string | null
  movements: Movement[]
  transfers: TransferHistory[]
  counts: CountHistory[]
  adjustments: AdjustmentHistory[]
  lastActor: string | null
  lastAt: string | null
  actors: Map<string, string>
}

const chartConfig = {
  onHand: { label: "On hand", color: "var(--chart-1)" },
} satisfies ChartConfig

function signed(value: number) {
  const label = `${value > 0 ? "+" : ""}${quantity(value)} pcs`
  const tone = value < 0 ? "text-destructive" : value > 0 ? "text-emerald-600" : ""
  return <span className={`tabular-nums ${tone}`}>{label}</span>
}

function AtCell({ at, actor, timeZone }: { at: string; actor: string | null; timeZone: string }) {
  return (
    <div>
      <div>{formatInZone(at, timeZone)}</div>
      {actor ? <div className="text-xs text-muted-foreground">by {actor}</div> : null}
    </div>
  )
}

function reasonLabel(reason: string) {
  if (reason === "sale") return "Sale"
  if (reason === "transfer_in") return "Transfer in"
  if (reason === "transfer_out") return "Transfer out"
  return statusLabel(reason)
}

function withNewCounts(movements: Omit<Movement, "newCount">[], onHand: number, locationId: string | null) {
  const scoped = movements
    .filter((row) => !locationId || row.location_id === locationId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
  let running = onHand
  return scoped.map((row) => {
    const next = { ...row, newCount: running }
    running -= Number(row.quantity)
    return next
  })
}

function matchNewCount(
  movements: Movement[],
  locationId: string,
  quantityValue: number,
  reasons: string[],
  around: string,
) {
  const target = new Date(around).getTime()
  const match = movements
    .filter((row) => row.location_id === locationId && reasons.includes(row.reason) && Number(row.quantity) === quantityValue)
    .sort((a, b) => Math.abs(new Date(a.created_at).getTime() - target) - Math.abs(new Date(b.created_at).getTime() - target))[0]
  return match?.newCount ?? null
}

function dailySeries(onHand: number, movements: Movement[], timeZone: string) {
  const days: string[] = []
  const now = new Date()
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = new Date(now)
    date.setDate(now.getDate() - offset)
    days.push(dayInZone(date, timeZone))
  }
  const newestFirst = [...movements].sort((a, b) => b.created_at.localeCompare(a.created_at))
  let running = onHand
  const closeByDay = new Map<string, number>()
  let index = 0
  for (let dayIndex = days.length - 1; dayIndex >= 0; dayIndex -= 1) {
    const day = days[dayIndex]
    closeByDay.set(day, running)
    while (index < newestFirst.length && dayInZone(newestFirst[index].created_at, timeZone) === day) {
      running -= Number(newestFirst[index].quantity)
      index += 1
    }
  }
  return days.map((day) => ({ day, onHand: closeByDay.get(day) ?? onHand }))
}

async function profileNames(supabase: FlowClient, ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))]
  if (unique.length === 0) return new Map<string, string>()
  const result = await supabase.from("profiles_directory").select("id, display_name, email").in("id", unique)
  if (result.error) throw new Error(result.error.message)
  return new Map(
    (result.data ?? [])
      .filter((row): row is typeof row & { id: string } => Boolean(row.id))
      .map((row) => [row.id, row.display_name || row.email || "Staff"]),
  )
}

async function loadStockDetail(
  supabase: FlowClient,
  business: BusinessRecord,
  row: StockPanelRow,
  locations: Record<string, string>,
): Promise<Loaded> {
  const [productRes, movementRes, balanceRes, transferLineRes, countLineRes, adjustmentLineRes] = await Promise.all([
    supabase
      .from("products")
      .select("id, brand_id, category_id, supplier_id")
      .eq("business_id", business.id)
      .eq("id", row.productId)
      .single(),
    supabase
      .from("inventory_movements")
      .select("id, location_id, quantity, reason, reference, created_at, created_by")
      .eq("business_id", business.id)
      .eq("product_id", row.productId)
      .order("created_at", { ascending: false }),
    supabase
      .from("inventory_balances")
      .select("location_id, quantity")
      .eq("business_id", business.id)
      .eq("product_id", row.productId),
    supabase
      .from("stock_transfer_lines")
      .select("id, requested_qty, received_qty, transfer_id")
      .eq("business_id", business.id)
      .eq("product_id", row.productId),
    supabase
      .from("stock_count_lines")
      .select("id, expected_qty, counted_qty, count_id")
      .eq("business_id", business.id)
      .eq("product_id", row.productId),
    supabase
      .from("stock_adjustment_lines")
      .select("id, quantity, adjustment_id")
      .eq("business_id", business.id)
      .eq("product_id", row.productId),
  ])
  const firstError = productRes.error || movementRes.error || balanceRes.error || transferLineRes.error || countLineRes.error || adjustmentLineRes.error
  if (firstError) throw new Error(firstError.message)

  const product = productRes.data
  const [brandRes, categoryRes, supplierRes, transferRes, countRes, adjustmentRes] = await Promise.all([
    product?.brand_id ? supabase.from("brands").select("name").eq("id", product.brand_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    product?.category_id ? supabase.from("categories").select("name").eq("id", product.category_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    product?.supplier_id ? supabase.from("suppliers").select("name").eq("id", product.supplier_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    (transferLineRes.data ?? []).length > 0
      ? supabase
          .from("stock_transfers")
          .select("id, number, from_location_id, to_location_id, status, received_at, created_by, updated_at")
          .in("id", [...new Set((transferLineRes.data ?? []).map((line) => line.transfer_id))])
      : Promise.resolve({ data: [], error: null }),
    (countLineRes.data ?? []).length > 0
      ? supabase
          .from("stock_counts")
          .select("id, number, location_id, status, counted_on, created_by, updated_at, created_at")
          .in("id", [...new Set((countLineRes.data ?? []).map((line) => line.count_id))])
      : Promise.resolve({ data: [], error: null }),
    (adjustmentLineRes.data ?? []).length > 0
      ? supabase
          .from("stock_adjustments")
          .select("id, number, location_id, adj_type, reason, status, created_by, updated_at, created_at")
          .in("id", [...new Set((adjustmentLineRes.data ?? []).map((line) => line.adjustment_id))])
      : Promise.resolve({ data: [], error: null }),
  ])
  const secondError = brandRes.error || categoryRes.error || supplierRes.error || transferRes.error || countRes.error || adjustmentRes.error
  if (secondError) throw new Error(secondError.message)

  const rawMovements = (movementRes.data ?? []).map((item) => ({ ...item, quantity: Number(item.quantity) }))
  const movements = withNewCounts(rawMovements, row.onHand, row.locationId)
  const locationOnHand = new Map((balanceRes.data ?? []).map((item) => [item.location_id, Number(item.quantity)]))
  const locationIds = [...new Set([...locationOnHand.keys(), ...rawMovements.map((item) => item.location_id)])]
  const locationMovements = locationIds.flatMap((locationId) =>
    withNewCounts(rawMovements, locationOnHand.get(locationId) ?? 0, locationId),
  )
  const actorIds = [
    ...rawMovements.map((item) => item.created_by),
    ...(transferRes.data ?? []).map((item) => item.created_by),
    ...(countRes.data ?? []).map((item) => item.created_by),
    ...(adjustmentRes.data ?? []).map((item) => item.created_by),
  ].filter((id): id is string => Boolean(id))
  const actors = await profileNames(supabase, actorIds)
  const transfersById = new Map((transferRes.data ?? []).map((item) => [item.id, item]))
  const countsById = new Map((countRes.data ?? []).map((item) => [item.id, item]))
  const adjustmentsById = new Map((adjustmentRes.data ?? []).map((item) => [item.id, item]))

  const transfers: TransferHistory[] = []
  for (const line of transferLineRes.data ?? []) {
    const transfer = transfersById.get(line.transfer_id)
    if (!transfer || Number(line.received_qty) <= 0) continue
    const received = Number(line.received_qty)
    const at = transfer.received_at ?? transfer.updated_at
    const actor = transfer.created_by ? actors.get(transfer.created_by) ?? null : null
    const legs = row.locationId
      ? [row.locationId]
      : [transfer.from_location_id, transfer.to_location_id]
    for (const locationId of legs) {
      if (locationId !== transfer.from_location_id && locationId !== transfer.to_location_id) continue
      const leaving = locationId === transfer.from_location_id
      transfers.push({
        id: `${transfer.id}-${locationId}`,
        number: transfer.number,
        outlet: leaving
          ? `To ${locations[transfer.to_location_id] ?? "Location"}`
          : `From ${locations[transfer.from_location_id] ?? "Location"}`,
        moved: leaving ? -received : received,
        newCount: matchNewCount(locationMovements, locationId, leaving ? -received : received, [leaving ? "transfer_out" : "transfer_in"], at),
        at,
        actor,
      })
    }
  }

  const counts: CountHistory[] = []
  for (const line of countLineRes.data ?? []) {
    const count = countsById.get(line.count_id)
    if (!count) continue
    if (row.locationId && count.location_id !== row.locationId) continue
    const counted = line.counted_qty == null ? null : Number(line.counted_qty)
    counts.push({
      id: count.id,
      number: count.number,
      status: count.status,
      location: locations[count.location_id] ?? "Location",
      change: counted == null ? null : counted - Number(line.expected_qty),
      newCount: counted,
      at: count.updated_at || count.created_at,
      actor: count.created_by ? actors.get(count.created_by) ?? null : null,
    })
  }

  const adjustments: AdjustmentHistory[] = []
  for (const line of adjustmentLineRes.data ?? []) {
    const adjustment = adjustmentsById.get(line.adjustment_id)
    if (!adjustment) continue
    if (row.locationId && adjustment.location_id !== row.locationId) continue
    const change = Number(line.quantity)
    const at = adjustment.updated_at || adjustment.created_at
    adjustments.push({
      id: adjustment.id,
      type: adjustmentTypes[adjustment.adj_type] ?? statusLabel(adjustment.adj_type),
      reason: adjustment.reason || adjustment.number,
      change,
      newCount:
        adjustment.status === "posted"
          ? matchNewCount(locationMovements, adjustment.location_id, change, [adjustment.adj_type], at)
          : null,
      at,
      actor: adjustment.created_by ? actors.get(adjustment.created_by) ?? null : null,
    })
  }

  const latest = movements[0]
  return {
    brand: brandRes.data?.name ?? null,
    category: categoryRes.data?.name ?? null,
    supplier: supplierRes.data?.name ?? null,
    movements,
    transfers: transfers.sort((a, b) => b.at.localeCompare(a.at)),
    counts: counts.sort((a, b) => b.at.localeCompare(a.at)),
    adjustments: adjustments.sort((a, b) => b.at.localeCompare(a.at)),
    lastActor: latest?.created_by ? actors.get(latest.created_by) ?? null : null,
    lastAt: latest?.created_at ?? null,
    actors,
  }
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 font-medium">{children}</span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function HistoryFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <Input value={value} onValueChange={onChange} placeholder="Filter" className="ml-auto max-w-48" />
}

function MetaChip({ children }: { children: React.ReactNode }) {
  return (
    <Badge variant="outline" className="h-7 gap-1.5 rounded-full border-border bg-background px-2.5 font-normal text-muted-foreground">
      {children}
    </Badge>
  )
}

export function StockSheet({
  business,
  supabase,
  row,
  locations,
  warehouses,
  productBalances,
  sold,
  canManage,
  version,
  editProductId,
  onOpenChange,
  onAdjust,
  onEditProductChange,
  onSaved,
}: {
  business: BusinessRecord
  supabase: FlowClient
  row: StockPanelRow | null
  locations: Record<string, string>
  warehouses: { id: string; name: string }[]
  productBalances: { location_id: string; quantity: number }[]
  sold: number
  canManage: boolean
  version: number
  editProductId: string | null
  onOpenChange: (open: boolean) => void
  onAdjust: (row: StockPanelRow) => void
  onEditProductChange: (productId: string | null) => void
  onSaved: () => Promise<void>
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadedKey, setLoadedKey] = useState("")
  const [failed, setFailed] = useState(false)
  const [changeFilter, setChangeFilter] = useState("")
  const [transferFilter, setTransferFilter] = useState("")
  const [countFilter, setCountFilter] = useState("")
  const [adjustmentFilter, setAdjustmentFilter] = useState("")
  const [scopeId, setScopeId] = useState(row?.locationId ?? "all")
  const warehouseItems = useMemo(
    () => ({ all: "All warehouses", ...Object.fromEntries(warehouses.map((warehouse) => [warehouse.id, warehouse.name])) }),
    [warehouses],
  )
  const scoped = useMemo(() => {
    if (!row) return null
    if (scopeId === "all") {
      return { ...row, location: "All warehouses", locationId: null, onHand: row.companyCount }
    }
    const warehouse = warehouses.find((item) => item.id === scopeId)
    const onHand = productBalances.find((item) => item.location_id === scopeId)
    return {
      ...row,
      location: warehouse?.name ?? locations[scopeId] ?? "Location",
      locationId: scopeId,
      onHand: onHand == null ? 0 : Number(onHand.quantity),
    }
  }, [locations, productBalances, row, scopeId, warehouses])
  const rowId = scoped?.id
  const onHand = scoped?.onHand
  const locationId = scoped?.locationId
  const productId = scoped?.productId
  const scopeKey = `${productId ?? ""}:${locationId ?? "all"}`

  useEffect(() => {
    if (!scoped) return
    let cancelled = false
    void loadStockDetail(supabase, business, scoped, locations)
      .then((data) => {
        if (cancelled) return
        setLoaded(data)
        setLoadedKey(scopeKey)
        setFailed(false)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setFailed(true)
        toast.error(error instanceof Error ? error.message : "Could not load the stock details.")
      })
    return () => {
      cancelled = true
    }
  }, [business, locationId, locations, onHand, productId, rowId, scopeKey, supabase, version])

  const detail = loaded && scoped && loadedKey === scopeKey ? loaded : null
  const daily = (sold || 0) / 28
  const daysLeft = daily <= 0 || !scoped ? "—" : `${Math.max(0, Math.round(scoped.onHand / daily))} days`
  const series = useMemo(
    () => (scoped && detail ? dailySeries(scoped.onHand, detail.movements, business.timezone) : []),
    [business.timezone, detail, scoped],
  )
  const lowest = series.length ? Math.min(...series.map((point) => point.onHand)) : 0
  const highest = series.length ? Math.max(...series.map((point) => point.onHand)) : 0
  const changeRows = (detail?.movements ?? []).filter((item) =>
    `${reasonLabel(item.reason)} ${item.reference ?? ""}`.toLowerCase().includes(changeFilter.trim().toLowerCase()),
  )
  const transferRows = (detail?.transfers ?? []).filter((item) =>
    `${item.number} ${item.outlet}`.toLowerCase().includes(transferFilter.trim().toLowerCase()),
  )
  const countRows = (detail?.counts ?? []).filter((item) =>
    `${item.number} ${item.location} ${item.status}`.toLowerCase().includes(countFilter.trim().toLowerCase()),
  )
  const adjustmentRows = (detail?.adjustments ?? []).filter((item) =>
    `${item.type} ${item.reason}`.toLowerCase().includes(adjustmentFilter.trim().toLowerCase()),
  )

  return (
    <Sheet
      open={row !== null}
      onOpenChange={(open) => {
        if (!open && editProductId) {
          onEditProductChange(null)
          return
        }
        onOpenChange(open)
      }}
    >
      <SheetContent
        showCloseButton={false}
        overlayClassName="top-12! bottom-0! h-auto! max-h-none!"
        className="top-12! bottom-0! h-auto! max-h-none! w-full gap-0 overflow-hidden sm:max-w-3xl data-[side=right]:sm:max-w-3xl"
        style={{ maxHeight: "none", height: "auto" }}
      >
        <SheetHeader className="shrink-0 border-b">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <SheetTitle className="min-w-0 flex-1 basis-40 truncate text-xl">{scoped?.product ?? "Stock"}</SheetTitle>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                {scoped ? (
                  <>
                    <Button type="button" variant="outline" size="sm" onClick={() => onEditProductChange(scoped.productId)}>
                      View product
                    </Button>
                    <Button type="button" size="sm" disabled={!canManage} onClick={() => onAdjust(scoped)}>
                      Adjust stock
                    </Button>
                  </>
                ) : null}
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={() => onOpenChange(false)}>
                  <XIcon />
                </Button>
              </div>
            </div>
            <SheetDescription className="sr-only">
              {scoped
                ? [
                    `${quantity(scoped.onHand)} pcs`,
                    scoped.location,
                    detail?.lastAt ? formatInZone(detail.lastAt, business.timezone, { day: "numeric", month: "short" }) : null,
                    detail?.lastActor,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Stock details"}
            </SheetDescription>
            {scoped ? (
              <div className="flex flex-wrap items-center gap-2">
                <MetaChip>
                  <span className="size-1.5 rounded-full bg-muted-foreground/70" aria-hidden />
                  {quantity(scoped.onHand)} pcs
                </MetaChip>
                <Select
                  value={scopeId}
                  items={warehouseItems}
                  onValueChange={(value) => setScopeId(value ?? "all")}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Warehouse"
                    className="h-7 gap-1.5 rounded-full border-border bg-background px-2.5 font-normal text-muted-foreground shadow-none dark:bg-background dark:hover:bg-muted/50 [&_svg]:size-3!"
                  >
                    <MapPin />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start" alignItemWithTrigger={false} className="min-w-48">
                    <SelectItem value="all">All warehouses</SelectItem>
                    {warehouses.map((warehouse) => (
                      <SelectItem key={warehouse.id} value={warehouse.id}>
                        {warehouse.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {detail?.lastAt ? (
                  <MetaChip>
                    <Clock />
                    {[
                      formatInZone(detail.lastAt, business.timezone, { day: "numeric", month: "short" }),
                      detail.lastActor,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </MetaChip>
                ) : null}
              </div>
            ) : null}
          </div>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-4 py-4">
          {failed ? (
            <p className="text-sm text-muted-foreground">This stock record could not be loaded.</p>
          ) : !detail || !scoped ? (
            <FormSkeleton />
          ) : (
            <Tabs defaultValue="details" className="gap-4">
              <TabsList variant="line" className="flex h-auto w-full flex-wrap justify-start gap-0 sm:flex-nowrap sm:justify-between">
                <TabsTrigger value="details" className="flex-none px-2 text-xs sm:min-w-0 sm:flex-1 sm:px-1.5 sm:text-sm">Details</TabsTrigger>
                <TabsTrigger value="changes" className="flex-none px-2 text-xs sm:min-w-0 sm:flex-1 sm:px-1.5 sm:text-sm">Stock changes</TabsTrigger>
                <TabsTrigger value="transfers" className="flex-none px-2 text-xs sm:min-w-0 sm:flex-1 sm:px-1.5 sm:text-sm">Transfers</TabsTrigger>
                <TabsTrigger value="counts" className="flex-none px-2 text-xs sm:min-w-0 sm:flex-1 sm:px-1.5 sm:text-sm">Stock counts</TabsTrigger>
                <TabsTrigger value="adjustments" className="flex-none px-2 text-xs sm:min-w-0 sm:flex-1 sm:px-1.5 sm:text-sm">Adjustments</TabsTrigger>
              </TabsList>

              <TabsContent value="details" className="flex flex-col gap-4">
                <Section title="Last 30 days">
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                    <div className="text-2xl font-medium tabular-nums">{quantity(scoped.onHand)} pcs</div>
                    <div className="text-xs text-muted-foreground">
                      Lowest {quantity(lowest)} · Highest {quantity(highest)}
                    </div>
                  </div>
                  <ChartContainer config={chartConfig} className="aspect-auto h-40 w-full">
                    <AreaChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} tickFormatter={(value) => String(value).slice(5)} />
                      <YAxis tickLine={false} axisLine={false} width={36} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area dataKey="onHand" type="monotone" fill="var(--color-onHand)" fillOpacity={0.15} stroke="var(--color-onHand)" strokeWidth={2} />
                    </AreaChart>
                  </ChartContainer>
                </Section>

                <Section title="Stock">
                  <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    <Detail label="On hand">{quantity(scoped.onHand)} pcs</Detail>
                    <Detail label="Days left">
                      {daysLeft}
                      <span className="mt-1 block text-xs font-normal text-muted-foreground">
                        {daily > 0
                          ? `${quantity(daily)} pcs a day, ${quantity(sold)} pcs sold in 28 days`
                          : "No sales in the last 28 days"}
                      </span>
                    </Detail>
                  </div>
                </Section>

                <Section title="Product">
                  <p className="mb-4 text-xs text-muted-foreground">Brand, category, supplier, barcode and SKU are the same at every outlet.</p>
                  <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    <Detail label="Reorder limit">{scoped.reorder > 0 ? `${quantity(scoped.reorder)} pcs` : "No limit"}</Detail>
                    <Detail label="Supplier">{detail.supplier ?? "No supplier"}</Detail>
                    <Detail label="Brand">{detail.brand ?? "No brand"}</Detail>
                    <Detail label="Category">{detail.category ?? "No category"}</Detail>
                    <Detail label="Barcode">{scoped.barcode || "—"}</Detail>
                    <Detail label="SKU">{scoped.sku || "—"}</Detail>
                  </div>
                </Section>

                <Section title="Value">
                  <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    <Detail label="Average cost">{money(scoped.cost, business.currency)} / pcs</Detail>
                    <Detail label="Sales price">{money(scoped.price, business.currency)} / pcs</Detail>
                    <Detail label="Total cost">{money(scoped.cost * scoped.onHand, business.currency)}</Detail>
                    <Detail label="Total sales value">{money(scoped.price * scoped.onHand, business.currency)}</Detail>
                    <Detail label="Total profit">{money((scoped.price - scoped.cost) * scoped.onHand, business.currency)}</Detail>
                  </div>
                </Section>
              </TabsContent>

              <TabsContent value="changes" className="flex flex-col gap-3">
                <HistoryFilter value={changeFilter} onChange={setChangeFilter} />
                {changeRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No stock changes yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-md border bg-background">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Change type</TableHead>
                          <TableHead>Details</TableHead>
                          <TableHead>Change</TableHead>
                          <TableHead>New count</TableHead>
                          <TableHead>Cost price</TableHead>
                          <TableHead>At</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {changeRows.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>{reasonLabel(item.reason)}</TableCell>
                            <TableCell>{item.reference || "—"}</TableCell>
                            <TableCell>{signed(item.quantity)}</TableCell>
                            <TableCell className="tabular-nums">{quantity(item.newCount)} pcs</TableCell>
                            <TableCell>{money(scoped.cost, business.currency)}</TableCell>
                            <TableCell>
                              <AtCell at={item.created_at} actor={item.created_by ? detail.actors.get(item.created_by) ?? null : null} timeZone={business.timezone} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="transfers" className="flex flex-col gap-3">
                <HistoryFilter value={transferFilter} onChange={setTransferFilter} />
                {transferRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No transfer has moved this yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-md border bg-background">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Transfer</TableHead>
                          <TableHead>Outlet</TableHead>
                          <TableHead>Moved</TableHead>
                          <TableHead>New count</TableHead>
                          <TableHead>Cost price</TableHead>
                          <TableHead>At</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {transferRows.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>
                              <div className="font-medium">{item.number}</div>
                              <div className="text-xs text-muted-foreground">Direct transfer</div>
                            </TableCell>
                            <TableCell>{item.outlet}</TableCell>
                            <TableCell>{signed(item.moved)}</TableCell>
                            <TableCell className="tabular-nums">{item.newCount == null ? "—" : `${quantity(item.newCount)} pcs`}</TableCell>
                            <TableCell>{money(scoped.cost, business.currency)}</TableCell>
                            <TableCell>
                              <AtCell at={item.at} actor={item.actor} timeZone={business.timezone} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="counts" className="flex flex-col gap-3">
                <HistoryFilter value={countFilter} onChange={setCountFilter} />
                {countRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No stock count has changed this yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-md border bg-background">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Count</TableHead>
                          <TableHead>Location</TableHead>
                          <TableHead>Change</TableHead>
                          <TableHead>New count</TableHead>
                          <TableHead>Cost price</TableHead>
                          <TableHead>At</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {countRows.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium">{item.number}</span>
                                <StatusBadge status={item.status} />
                              </div>
                            </TableCell>
                            <TableCell>{item.location}</TableCell>
                            <TableCell>{item.change == null ? "—" : signed(item.change)}</TableCell>
                            <TableCell className="tabular-nums">{item.newCount == null ? "—" : `${quantity(item.newCount)} pcs`}</TableCell>
                            <TableCell>{money(scoped.cost, business.currency)}</TableCell>
                            <TableCell>
                              <AtCell at={item.at} actor={item.actor} timeZone={business.timezone} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="adjustments" className="flex flex-col gap-3">
                <HistoryFilter value={adjustmentFilter} onChange={setAdjustmentFilter} />
                {adjustmentRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No adjustment has changed this yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-md border bg-background">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Adjustment</TableHead>
                          <TableHead>Reason</TableHead>
                          <TableHead>Change</TableHead>
                          <TableHead>New count</TableHead>
                          <TableHead>Cost price</TableHead>
                          <TableHead>At</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {adjustmentRows.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>{item.type}</TableCell>
                            <TableCell>{item.reason}</TableCell>
                            <TableCell>{signed(item.change)}</TableCell>
                            <TableCell className="tabular-nums">{item.newCount == null ? "—" : `${quantity(item.newCount)} pcs`}</TableCell>
                            <TableCell>{money(scoped.cost, business.currency)}</TableCell>
                            <TableCell>
                              <AtCell at={item.at} actor={item.actor} timeZone={business.timezone} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          )}
        </div>
        <EditProductSheet
          productId={editProductId}
          business={business}
          supabase={supabase}
          onOpenChange={(open) => {
            if (!open) onEditProductChange(null)
          }}
          onSaved={onSaved}
        />
      </SheetContent>
    </Sheet>
  )
}
