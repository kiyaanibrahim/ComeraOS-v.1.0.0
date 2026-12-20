"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { BanIcon, CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, ClockIcon, GripHorizontalIcon, MinusIcon, MoreHorizontalIcon, PackageIcon, PenLineIcon, PlusIcon, ReceiptTextIcon, SquareIcon, Undo2Icon, UsersIcon } from "lucide-react"
import { Bar, BarChart, Cell, Line, LineChart, XAxis, YAxis } from "recharts"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  axisTick,
  chartCeiling,
  formatCount,
  formatMoney,
  hourName,
  hourTick,
  type HomeSnapshot,
} from "@/lib/home-analytics"
import { percentChange } from "@/lib/stat-series"
import { cn } from "@/lib/utils"
import { trendTone } from "@/components/analytics/status-badge"
import { AppMark } from "@/components/floor/app-mark"
import { HomeBusinessSwitcher } from "@/components/team-switcher"
import { homeApps } from "@/lib/nav"
import {
  defaultPlacement,
  homeWidgetIds,
  homeWidgetLabels,
  migrateLocalWidgets,
  type HomeWidgetId,
  type HomeWidgetPlacement,
} from "@/lib/home-widgets"
import { createClient } from "@/lib/supabase/client"

const plot = "rounded-lg bg-foreground/10"

function Move({
  current,
  prior,
  invert = false,
  suffix,
}: {
  current: number
  prior: number
  invert?: boolean
  suffix?: string
}) {
  const delta = percentChange(current, prior)
  const flat = current === prior || (delta != null && Math.abs(delta) < 0.05)
  if (flat) return <span className="text-sm text-muted-foreground">No change</span>
  const direction = current < prior ? -1 : 1
  const tone = trendTone(direction, invert)
  const Icon = direction < 0 ? ChevronDownIcon : ChevronUpIcon
  const color = tone === "positive" ? "text-positive" : tone === "negative" ? "text-destructive" : "text-muted-foreground"
  const rounded = delta == null ? null : Math.abs(delta)
  const text = rounded == null ? "" : Number.isInteger(rounded) ? `${rounded.toFixed(0)}%` : `${rounded.toFixed(1)}%`
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className={cn("inline-flex items-center font-medium tabular-nums", color)}>
        <Icon className="size-3.5" />
        {text}
      </span>
      {suffix ? <span className="text-muted-foreground">{suffix}</span> : null}
    </span>
  )
}

function WhiteBars({ values, labels, money, currency }: { values: number[]; labels: string[]; money: boolean; currency: string }) {
  const config = { value: { label: money ? "Revenue" : "Bills", color: "oklch(1 0 0)" } } satisfies ChartConfig
  const data = values.map((value, index) => ({
    label: labels[index] ?? "",
    value,
    today: index === values.length - 1,
  }))
  const ceiling = chartCeiling(values)
  const ticks = ceiling <= 8 ? Array.from({ length: ceiling + 1 }, (_, index) => index) : undefined
  return (
    <ChartContainer config={config} className={cn(plot, "aspect-auto h-[220px] w-full")}>
      <BarChart data={data} margin={{ top: 12, right: 16, left: 0, bottom: 0 }} barCategoryGap={2}>
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={28}
          tick={{ fontSize: 11 }}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={40}
          domain={[0, ceiling]}
          ticks={ticks}
          allowDecimals={false}
          tick={{ fontSize: 11 }}
          tickFormatter={axisTick}
        />
        <ChartTooltip
          cursor={{ fill: "oklch(1 0 0 / 0.18)" }}
          content={
            <ChartTooltipContent
              hideIndicator
              formatter={(value, _name, item) => {
                const label = (item?.payload as { label?: string } | undefined)?.label ?? ""
                const shown = money ? formatMoney(Number(value), currency) : formatCount(Number(value))
                return (
                  <div className="flex w-full items-center justify-between gap-4">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium tabular-nums">{shown}</span>
                  </div>
                )
              }}
            />
          }
        />
        <Bar dataKey="value" radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false}>
          {data.map((entry) => (
            <Cell key={entry.label} fill="oklch(1 0 0)" fillOpacity={entry.today ? 0.45 : 1} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}

function WhiteLines({
  today,
  compare,
  compareLabel,
  nowHour,
  currency,
}: {
  today: (number | null)[]
  compare: number[]
  compareLabel: string
  nowHour: number
  currency: string
}) {
  const config = {
    today: { label: "Today", color: "oklch(1 0 0)" },
    compare: { label: compareLabel, color: "oklch(1 0 0 / 0.5)" },
  } satisfies ChartConfig
  const data = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: hourName(hour),
    today: today[hour] ?? null,
    compare: compare[hour] ?? 0,
  }))
  const ceiling = chartCeiling([...today.filter((value): value is number => value != null), ...compare])
  return (
    <div className="relative">
      <div className="pointer-events-none absolute top-2 left-12 z-10 flex items-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-white" />
          Today
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-white/50" />
          {compareLabel}
        </span>
      </div>
      <ChartContainer config={config} className={cn(plot, "aspect-auto h-[180px] w-full")}>
        <LineChart data={data} margin={{ top: 22, right: 12, left: 0, bottom: 0 }}>
          <XAxis
            dataKey="hour"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            ticks={[6, 12, 18, 23]}
            tick={{ fontSize: 11 }}
            tickFormatter={(value) => hourTick(Number(value))}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={40}
            domain={[0, ceiling]}
            tick={{ fontSize: 11 }}
            tickFormatter={axisTick}
          />
          <ChartTooltip
            cursor={{ stroke: "oklch(1 0 0 / 0.35)" }}
            content={
              <ChartTooltipContent
                labelFormatter={(_label, payload) => {
                  const hour = (payload?.[0]?.payload as { label?: string } | undefined)?.label
                  return hour ?? ""
                }}
                formatter={(value, name) => (
                  <div className="flex w-full items-center justify-between gap-4">
                    <span className="text-muted-foreground">{name === "today" ? "Today" : compareLabel}</span>
                    <span className="font-medium tabular-nums">{formatMoney(Number(value), currency)}</span>
                  </div>
                )}
              />
            }
          />
          <Line
            dataKey="compare"
            type="monotone"
            stroke="oklch(1 0 0 / 0.5)"
            strokeWidth={2}
            dot={(props) => endDot(props, 23, "oklch(1 0 0 / 0.7)")}
            activeDot={{ r: 4, fill: "oklch(1 0 0 / 0.7)" }}
            isAnimationActive={false}
          />
          <Line
            dataKey="today"
            type="monotone"
            stroke="oklch(1 0 0)"
            strokeWidth={2}
            connectNulls={false}
            dot={(props) => endDot(props, nowHour, "oklch(1 0 0)")}
            activeDot={{ r: 4, fill: "oklch(1 0 0)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </div>
  )
}

function endDot(
  props: { cx?: number; cy?: number; index?: number; value?: number | null },
  last: number,
  fill: string,
) {
  const { cx, cy, index, value } = props
  if (index !== last || cx == null || cy == null || value == null) return <g key={index ?? "dot"} />
  return <circle key={index} cx={cx} cy={cy} r={3.5} fill={fill} />
}

function Trend({ values }: { values: number[] }) {
  const high = Math.max(...values, 0)
  return (
    <div className={cn(plot, "flex h-8 w-24 items-end gap-px px-1 py-1")} aria-hidden>
      {values.map((value, index) => (
        <span
          key={index}
          className="min-w-px flex-1 rounded-[1px] bg-white"
          style={{
            height: `${high <= 0 ? 18 : Math.max(value > 0 ? 18 : 8, (value / high) * 100)}%`,
            opacity: value > 0 ? 1 : 0.35,
          }}
        />
      ))}
    </div>
  )
}

function Metric({
  icon,
  label,
  value,
  current,
  prior,
  invert = false,
}: {
  icon: ReactNode
  label: string
  value: string
  current: number
  prior: number
  invert?: boolean
}) {
  return (
    <div className="flex min-w-max flex-col gap-2 px-2 py-4">
      <div className="flex items-center gap-1.5 whitespace-nowrap text-sm text-muted-foreground">
        {icon}
        <span>{label}</span>
      </div>
      <p className="text-2xl font-medium tracking-tight tabular-nums">{value}</p>
      <Move current={current} prior={prior} invert={invert} />
    </div>
  )
}

const registerPageSize = 3
const registerOverdueHours = 18

type RegisterSort = "attention" | "sales" | "name"

function registerState(place: HomeSnapshot["floor"]["locations"][number]) {
  if (!place.register || !place.open) return "closed" as const
  if ((place.openHours ?? 0) >= registerOverdueHours) return "overdue" as const
  return "open" as const
}

function floorMoney(value: number, currency: string) {
  const whole = Math.abs(value - Math.round(value)) < 0.005
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(value)
  } catch {
    return formatMoney(value, currency)
  }
}

function RegisterFloor({
  snapshot,
  editing,
  onRemove,
}: {
  snapshot: HomeSnapshot
  editing: boolean
  onRemove: () => void
}) {
  const registers = snapshot.floor.locations.filter((place) => place.register)
  const [sort, setSort] = useState<RegisterSort>("attention")
  const [page, setPage] = useState(0)
  const ordered = [...registers].sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name)
    if (sort === "sales") return b.revenue - a.revenue || a.name.localeCompare(b.name)
    const rank = { overdue: 0, closed: 1, open: 2 }
    const byState = rank[registerState(a)] - rank[registerState(b)]
    if (byState !== 0) return byState
    return (b.openHours ?? 0) - (a.openHours ?? 0) || a.name.localeCompare(b.name)
  })
  const pages = Math.max(1, Math.ceil(ordered.length / registerPageSize))
  const current = Math.min(page, pages - 1)
  const start = current * registerPageSize
  const visible = ordered.slice(start, start + registerPageSize)
  const overdue = registers.filter((place) => registerState(place) === "overdue").length
  const open = registers.filter((place) => registerState(place) === "open").length
  const closed = registers.filter((place) => registerState(place) === "closed").length

  return (
    <div className="relative">
      {editing ? (
        <button
          type="button"
          aria-label="Remove Registers widget"
          className="absolute -top-2 -left-2 z-20 flex size-6 items-center justify-center rounded-full bg-foreground text-background"
          onClick={onRemove}
        >
          <MinusIcon className="size-3.5" />
        </button>
      ) : null}
    <Card className="gap-0 py-0">
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div>
          <h2 className="text-sm font-medium">Registers</h2>
          <p className="text-xs text-muted-foreground">Today&apos;s performance by location</p>
        </div>
        <Link href={`${snapshot.base}/pos/register`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          View all
          <ChevronRightIcon className="size-4" />
        </Link>
      </div>
      <div className="flex flex-wrap gap-2 px-4 pt-3">
        <Badge variant="outline">{formatCount(registers.length)} {registers.length === 1 ? "register" : "registers"}</Badge>
        {open > 0 ? <Badge variant="positive">{formatCount(open)} open</Badge> : null}
        <Badge variant="secondary">{formatCount(closed)} closed</Badge>
        {overdue > 0 ? <Badge variant="warning">{formatCount(overdue)} overdue</Badge> : null}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3 border-t px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Sort by</p>
          <Select
            value={sort}
            items={{ attention: "Needs attention", sales: "Today's sales", name: "Name" }}
            onValueChange={(value) => {
              if (value !== "attention" && value !== "sales" && value !== "name") return
              setSort(value)
              setPage(0)
            }}
          >
            <SelectTrigger aria-label="Sort registers" className="h-7 border-0 bg-transparent px-0 font-medium shadow-none dark:bg-transparent">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start">
              <SelectItem value="attention">Needs attention</SelectItem>
              <SelectItem value="sales">Today&apos;s sales</SelectItem>
              <SelectItem value="name">Name</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-1 text-sm text-muted-foreground">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Previous registers" disabled={current === 0} onClick={() => setPage(current - 1)}>
            <ChevronLeftIcon />
          </Button>
          <span className="tabular-nums">{ordered.length === 0 ? "0 of 0" : `${start + 1}–${start + visible.length} of ${ordered.length}`}</span>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Next registers" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            <ChevronRightIcon />
          </Button>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">No registers yet.</p>
      ) : (
        <div className="grid gap-3 px-4 pb-4 sm:grid-cols-3">
          {visible.map((place) => {
            const state = registerState(place)
            const selected = snapshot.selectedLocation === place.id
            const href = selected ? snapshot.base : `${snapshot.base}?location=${place.id}`
            const detail = state === "overdue"
              ? `Open for ${place.openHours}h`
              : state === "open" && place.since
                ? `Since ${place.since}`
                : "Session ended"
            return (
              <Link
                key={place.id}
                href={href}
                className={cn("flex min-w-0 flex-col rounded-xl border p-4 hover:bg-muted/40", selected && "bg-muted/40")}
              >
                <p className="truncate font-medium">{place.name}</p>
                <div className="mt-2 flex items-center gap-2">
                  <Badge variant={state === "open" ? "positive" : state === "overdue" ? "warning" : "secondary"}>
                    {state === "open" ? "Open" : state === "overdue" ? "Overdue" : "Closed"}
                  </Badge>
                  <span className="truncate text-sm text-muted-foreground">{detail}</span>
                </div>
                <p className="mt-4 text-sm text-muted-foreground">Today&apos;s sales</p>
                <p className="text-2xl font-medium tracking-tight tabular-nums">{floorMoney(place.revenue, snapshot.currency)}</p>
                <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-2">
                    <ReceiptTextIcon className="size-4" />
                    {formatCount(place.bills)} {place.bills === 1 ? "bill" : "bills"}
                  </span>
                  <ChevronRightIcon className="size-4" />
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </Card>
    </div>
  )
}

function StockCard({ snapshot }: { snapshot: HomeSnapshot }) {
  const rows = [
    { label: "Low stock items", value: snapshot.stock.low, href: `${snapshot.base}/inventory`, icon: SquareIcon },
    { label: "In transit", value: snapshot.stock.inTransit, href: `${snapshot.base}/procurement`, icon: PenLineIcon },
    { label: "Ready to receive", value: snapshot.stock.ready, href: `${snapshot.base}/procurement`, icon: CheckIcon },
    { label: "Draft orders", value: snapshot.stock.drafts, href: `${snapshot.base}/procurement/drafts`, icon: ClockIcon },
  ]
  const inSync = snapshot.stock.low === 0
  return (
    <Card className="gap-0 py-0">
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div>
          <h2 className="text-sm font-medium">Stock & buying</h2>
          <p className="text-xs text-muted-foreground">At your locations</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label="Stock and buying" />}
          >
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem render={<Link href={`${snapshot.base}/inventory`} />}>Inventory</DropdownMenuItem>
            <DropdownMenuItem render={<Link href={`${snapshot.base}/procurement`} />}>Shipment tracker</DropdownMenuItem>
            <DropdownMenuItem render={<Link href={`${snapshot.base}/procurement/drafts`} />}>Draft orders</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ul className="mt-2">
        {rows.map((row) => {
          const Icon = row.icon
          return (
            <li key={row.label} className="border-t">
              <Link href={row.href} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
                <span className="flex size-7 items-center justify-center rounded-md bg-muted text-foreground">
                  <Icon className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1 text-sm">{row.label}</span>
                <span className="text-sm tabular-nums text-muted-foreground">{formatCount(row.value)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="flex items-center gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
        <span className={cn("size-1.5 shrink-0 rounded-full", inSync ? "bg-positive" : "bg-foreground")} />
        {inSync ? "Floor stock and purchases in sync" : "Some items are under the reorder level"}
      </p>
    </Card>
  )
}

type SalesWidgetId = Exclude<HomeWidgetId, "registers">
type WidgetColumn = "main" | "side"

const salesWidgetIds: SalesWidgetId[] = ["net", "today", "month", "stock", "top"]

async function saveHomeLayout(businessId: string, widgets: HomeWidgetPlacement[]) {
  const supabase = createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return false
  const { error } = await supabase.from("home_layouts").upsert(
    {
      business_id: businessId,
      user_id: data.user.id,
      widgets,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "business_id,user_id" },
  )
  return !error
}

function FloorBoard({
  layout,
  editing,
  widgets,
  onMove,
  onRemove,
}: {
  layout: HomeWidgetPlacement[]
  editing: boolean
  widgets: Record<SalesWidgetId, ReactNode>
  onMove: (next: HomeWidgetPlacement[]) => void
  onRemove: (id: SalesWidgetId) => void
}) {
  const sales = layout.filter((item): item is HomeWidgetPlacement & { id: SalesWidgetId; column: WidgetColumn } => item.id !== "registers" && (item.column === "main" || item.column === "side"))

  function move(draggedId: SalesWidgetId, target: { id?: SalesWidgetId; column: WidgetColumn }) {
    const nextSales = sales.filter((item) => item.id !== draggedId)
    const placement = { id: draggedId, column: target.column }
    const index = target.id ? nextSales.findIndex((item) => item.id === target.id) : -1
    if (index >= 0) nextSales.splice(index, 0, placement)
    else nextSales.push(placement)
    const registers = layout.filter((item) => item.id === "registers")
    onMove([...registers, ...nextSales])
  }

  function dropId(event: React.DragEvent) {
    const id = event.dataTransfer.getData("text/plain")
    if (!salesWidgetIds.includes(id as SalesWidgetId)) return null
    return id as SalesWidgetId
  }

  const columns = (["main", "side"] as const).filter((column) => sales.some((item) => item.column === column))
  if (sales.length === 0) return null

  return (
    <div
      className={cn(
        "flex flex-col gap-4",
        columns.length > 1 && "xl:grid xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] xl:items-start",
      )}
    >
      {columns.map((column) => (
        <div key={column} className="contents xl:flex xl:min-h-16 xl:min-w-0 xl:flex-col xl:gap-4">
          {sales.map((item, index) =>
            item.column === column ? (
              <div
                key={item.id}
                className="group relative min-w-0"
                style={{ order: index }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  const id = dropId(event)
                  if (id && id !== item.id) move(id, { id: item.id, column })
                }}
              >
                {editing ? (
                  <button
                    type="button"
                    aria-label={`Remove ${homeWidgetLabels[item.id]} widget`}
                    className="absolute -top-2 -left-2 z-20 flex size-6 items-center justify-center rounded-full bg-foreground text-background"
                    onClick={() => onRemove(item.id)}
                  >
                    <MinusIcon className="size-3.5" />
                  </button>
                ) : null}
                <button
                  type="button"
                  draggable
                  aria-label={`Move ${item.id} widget`}
                  className={cn(
                    "absolute top-2 left-1/2 z-10 flex h-5 w-8 -translate-x-1/2 cursor-grab items-center justify-center rounded-md text-muted-foreground focus-visible:opacity-100 active:cursor-grabbing",
                    editing ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                  )}
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", item.id)
                    event.dataTransfer.effectAllowed = "move"
                  }}
                >
                  <GripHorizontalIcon className="size-4" />
                </button>
                {widgets[item.id]}
              </div>
            ) : null,
          )}
          <div
            className="hidden xl:block xl:min-h-8 xl:flex-1"
            style={{ order: 100 }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              const id = dropId(event)
              if (id) move(id, { column })
            }}
          />
        </div>
      ))}
    </div>
  )
}

export function HomeDesk({ snapshot }: { snapshot: HomeSnapshot }) {
  const router = useRouter()
  const [metric, setMetric] = useState<"revenue" | "count">("revenue")
  const [compare, setCompare] = useState<"yesterday" | "weekday">("yesterday")
  const revenue = metric === "revenue"
  const versus = compare === "yesterday" ? "Yesterday" : `Last ${snapshot.today.weekdayName}`
  const priorNow = compare === "yesterday" ? snapshot.today.yesterdayNow : snapshot.today.weekdayNow
  const compareSeries = compare === "yesterday" ? snapshot.today.yesterdayRunning : snapshot.today.weekdayRunning

  const businessKey = snapshot.base.replace(/^\/app\//, "")
  const apps = homeApps(businessKey, snapshot.enabledKeys)
  const [editing, setEditing] = useState(false)
  const widgetKey = JSON.stringify(snapshot.widgets)
  const [layout, setLayout] = useState(snapshot.widgets)
  const [layoutKey, setLayoutKey] = useState(widgetKey)
  if (layoutKey !== widgetKey) {
    setLayoutKey(widgetKey)
    setLayout(snapshot.widgets)
  }

  const migrated = useRef(false)
  useEffect(() => {
    if (snapshot.layoutSaved || migrated.current) return
    migrated.current = true
    const key = `comera-floor-widgets:${businessKey}`
    const widgets = migrateLocalWidgets(localStorage.getItem(key))
    void saveHomeLayout(snapshot.businessId, widgets).then((saved) => {
      if (!saved) {
        migrated.current = false
        return
      }
      localStorage.removeItem(key)
      if (JSON.stringify(widgets) !== JSON.stringify(snapshot.widgets)) router.refresh()
    })
  }, [businessKey, router, snapshot.businessId, snapshot.layoutSaved, snapshot.widgets])

  function commit(next: HomeWidgetPlacement[]) {
    const before = layout.map((item) => item.id).sort().join()
    const after = next.map((item) => item.id).sort().join()
    setLayout(next)
    void saveHomeLayout(snapshot.businessId, next).then((saved) => {
      if (!saved || before !== after) router.refresh()
    })
  }

  const missing = homeWidgetIds.filter((id) => !layout.some((item) => item.id === id))
  const showRegisters = layout.some((item) => item.id === "registers")

  return (
    <div className="flex flex-col gap-20 pb-20">
      <section>
      <div className="flex flex-col gap-4 pt-8 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{snapshot.dateLine}</p>
          <h1 className="font-heading text-4xl font-medium tracking-tight">{snapshot.greeting}</h1>
          <p className="text-sm text-muted-foreground">Today&apos;s register, the stock on the floor, and what still needs receiving.</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-56">
          <HomeBusinessSwitcher businessKey={businessKey} />
          <Select
            value={snapshot.selectedLocation ?? "all"}
            items={{
              all: "All locations",
              ...Object.fromEntries(snapshot.places.map((place) => [place.id, place.name])),
            }}
            onValueChange={(value) => {
              const next = !value || value === "all" ? snapshot.base : `${snapshot.base}?location=${value}`
              router.push(next)
            }}
          >
            <SelectTrigger className="w-full" aria-label="Location">
              <SelectValue placeholder="All locations" />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">All locations</SelectItem>
              {snapshot.places.map((place) => (
                <SelectItem key={place.id} value={place.id}>
                  {place.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-heading text-lg font-medium tracking-tight">Apps</h2>
        <div className="flex flex-wrap gap-1">
          {apps.map((app) => (
            <Link
              key={app.id}
              href={app.href}
              className="flex w-[4.75rem] flex-col items-center gap-2 rounded-lg px-1 py-2 text-center hover:bg-muted"
            >
              <AppMark id={app.id} />
              <span className="text-xs leading-tight">{app.title}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {missing.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
              <PlusIcon />
              Add widget
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {missing.map((id) => (
                <DropdownMenuItem
                  key={id}
                  onClick={() => {
                    const placement = defaultPlacement(id)
                    commit(id === "registers" ? [placement, ...layout] : [...layout, placement])
                  }}
                >
                  {homeWidgetLabels[id]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <Button type="button" variant={editing ? "default" : "outline"} onClick={() => setEditing((value) => !value)}>
          {editing ? "Done" : "Edit"}
        </Button>
      </div>
      {showRegisters ? (
        <RegisterFloor
          snapshot={snapshot}
          editing={editing}
          onRemove={() => commit(layout.filter((item) => item.id !== "registers"))}
        />
      ) : null}
      {layout.length === 0 ? (
        <p className="text-sm text-muted-foreground">No widgets on this home. Add one to see it here.</p>
      ) : null}
      <FloorBoard
        layout={layout}
        editing={editing}
        onMove={commit}
        onRemove={(id) => commit(layout.filter((item) => item.id !== id))}
        widgets={{
        net: (
        <Card className="gap-3 py-4">
          <div className="flex items-start justify-between gap-3 px-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">Net sales</p>
              <p className="text-xs text-muted-foreground">
                {revenue ? "Daily net revenue · last 30 days" : "Completed bills · last 30 days"}
              </p>
              <p className="mt-3 text-4xl font-medium tracking-tight tabular-nums">
                {revenue ? formatMoney(snapshot.net.totalRevenue, snapshot.currency) : formatCount(snapshot.net.totalCount)}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">{snapshot.net.todayLabel} · so far</p>
              <p className="text-xl font-medium tracking-tight tabular-nums">
                {revenue ? formatMoney(snapshot.net.todayRevenue, snapshot.currency) : formatCount(snapshot.net.todayCount)}
              </p>
            </div>
            <div className="flex rounded-lg border p-0.5" role="group" aria-label="Net sales measure">
              {(["revenue", "count"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground",
                    metric === item && "bg-muted text-foreground",
                  )}
                  aria-pressed={metric === item}
                  onClick={() => setMetric(item)}
                >
                  {item === "revenue" ? "Revenue" : "Count"}
                </button>
              ))}
            </div>
          </div>
          <div className="px-2">
            <WhiteBars
              values={revenue ? snapshot.net.revenue : snapshot.net.counts}
              labels={snapshot.net.labels}
              money={revenue}
              currency={snapshot.currency}
            />
          </div>
        </Card>
        ),
        today: (
        <Card className="gap-3 py-4">
          <div className="flex flex-col gap-3 px-4">
            <div>
              <p className="text-sm text-muted-foreground">Today so far · Total sales</p>
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                <p className="text-4xl font-medium tracking-tight tabular-nums">
                  {formatMoney(snapshot.today.soFar, snapshot.currency)}
                </p>
                <Move current={snapshot.today.soFar} prior={priorNow} suffix={`vs ${versus}`} />
              </div>
            </div>
            <div className="flex w-fit rounded-lg bg-muted p-0.5" role="group" aria-label="Compare today with">
              {(
                [
                  ["yesterday", "vs Yesterday"],
                  ["weekday", `vs Last ${snapshot.today.weekdayName}`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground",
                    compare === value && "bg-card text-foreground shadow-sm",
                  )}
                  aria-pressed={compare === value}
                  onClick={() => setCompare(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">by midnight · Today</p>
              <p className="text-lg font-medium tabular-nums">{formatMoney(snapshot.today.soFar, snapshot.currency)}</p>
            </div>
          </div>
          <div className="px-2">
            <WhiteLines
              today={snapshot.today.todayRunning}
              compare={compareSeries}
              compareLabel={versus}
              nowHour={snapshot.today.nowHour}
              currency={snapshot.currency}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 px-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Credit sales</p>
              <p className="mt-1 font-medium tabular-nums">{formatMoney(snapshot.today.credit, snapshot.currency)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Bills today</p>
              <p className="mt-1 font-medium tabular-nums">{formatCount(snapshot.today.bills)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Yesterday (full day)</p>
              <p className="mt-1 font-medium tabular-nums">{formatMoney(snapshot.today.yesterdayFull, snapshot.currency)}</p>
            </div>
          </div>
        </Card>
        ),
        month: (
      <Card className="gap-0 py-0">
        <div className="px-4 pt-4">
          <p className="text-sm font-medium">This month</p>
          <p className="text-xs text-muted-foreground">{snapshot.month.label}</p>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-[repeat(4,minmax(max-content,1fr))]">
          <Metric
            icon={<UsersIcon className="size-4" />}
            label="Customers"
            value={formatCount(snapshot.month.customers)}
            current={snapshot.month.customers}
            prior={snapshot.month.customersPrior}
          />
          <Metric
            icon={<PackageIcon className="size-4" />}
            label="Products sold"
            value={formatCount(snapshot.month.units)}
            current={snapshot.month.units}
            prior={snapshot.month.unitsPrior}
          />
          <Metric
            icon={<Undo2Icon className="size-4" />}
            label="Refunds"
            value={formatCount(snapshot.month.refunds)}
            current={snapshot.month.refunds}
            prior={snapshot.month.refundsPrior}
            invert
          />
          <Metric
            icon={<BanIcon className="size-4" />}
            label="Voids"
            value={formatCount(snapshot.month.voids)}
            current={snapshot.month.voids}
            prior={snapshot.month.voidsPrior}
            invert
          />
        </div>
      </Card>
        ),
        stock: <StockCard snapshot={snapshot} />,
        top: (
      <Card className="gap-0 py-0">
        <div className="px-4 pt-4 pb-2">
          <h2 className="text-sm font-medium">Top selling products</h2>
          <p className="text-xs text-muted-foreground">Your best movers · last 30 days</p>
        </div>
        {snapshot.top.length === 0 ? (
          <p className="px-4 pt-2 pb-4 text-sm text-muted-foreground">No completed sales in the last 30 days.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="w-10 px-4 py-2 font-medium">#</th>
                  <th className="px-2 py-2 font-medium">Product</th>
                  <th className="px-2 py-2 text-right font-medium">Revenue</th>
                  <th className="px-2 py-2 text-right font-medium">Sold</th>
                  <th className="px-4 py-2 text-right font-medium">Trend</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.top.map((product, index) => (
                  <tr key={product.name} className="border-t">
                    <td className="px-4 py-3 text-muted-foreground tabular-nums">{index + 1}</td>
                    <td className="max-w-[240px] truncate px-2 py-3 font-medium">{product.name}</td>
                    <td className="px-2 py-3 text-right tabular-nums">{formatMoney(product.revenue, snapshot.currency)}</td>
                    <td className="px-2 py-3 text-right text-muted-foreground tabular-nums">
                      {formatCount(product.sold)} pcs
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end">
                        <Trend values={product.trend} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
        ),
        }}
      />
      </section>
    </div>
  )
}
