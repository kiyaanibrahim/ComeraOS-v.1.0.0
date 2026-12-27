import type { HomeWidgetPlacement } from "@/lib/home-widgets"

export type HomePlace = { id: string; name: string }

export type HomeSnapshot = {
  greeting: string
  dateLine: string
  currency: string
  base: string
  businessId: string
  widgets: HomeWidgetPlacement[]
  layoutSaved: boolean
  analyticsHref: string
  places: HomePlace[]
  selectedLocation: string | null
  net: {
    days: string[]
    labels: string[]
    revenue: number[]
    counts: number[]
    totalRevenue: number
    totalCount: number
    todayRevenue: number
    todayCount: number
    todayLabel: string
  }
  today: {
    soFar: number
    yesterdayNow: number
    weekdayNow: number
    yesterdayFull: number
    credit: number
    bills: number
    nowHour: number
    weekdayName: string
    todayRunning: (number | null)[]
    yesterdayRunning: number[]
    weekdayRunning: number[]
  }
  month: {
    label: string
    customers: number
    customersPrior: number
    units: number
    unitsPrior: number
    refunds: number
    refundsPrior: number
    voids: number
    voidsPrior: number
  }
  top: { name: string; revenue: number; sold: number; trend: number[] }[]
  stock: {
    low: number
    inTransit: number
    ready: number
    drafts: number
  }
  floor: {
    open: number
    closed: number
    locations: {
      id: string
      name: string
      open: boolean
      register: string | null
      registerId: string | null
      since: string | null
      openHours: number | null
      revenue: number
      bills: number
      yesterday: number
    }[]
  }
  enabledKeys: string[]
}

const readyStages = new Set(["arrived", "customs", "cleared", "received"])

export function locationFloor(input: {
  places: { id: string; name: string }[]
  registers: { id: string; name: string; location_id: string; status: string }[]
  sessions: { register_id: string; opened_at: string; status: string }[]
  orders: { total: number; created_at: string; location_id: string | null; status: string }[]
  zone: string
  today: string
  yesterday: string
}) {
  const openSessions = new Map<string, string>()
  for (const session of input.sessions) {
    if (session.status !== "open") continue
    const current = openSessions.get(session.register_id)
    if (!current || session.opened_at > current) openSessions.set(session.register_id, session.opened_at)
  }
  const registerByPlace = new Map<string, { id: string; name: string; open: boolean; since: string | null }>()
  let open = 0
  let closed = 0
  for (const register of input.registers) {
    if (register.status !== "active") continue
    const opened = openSessions.get(register.id) ?? null
    if (opened) open += 1
    else closed += 1
    const next = { id: register.id, name: register.name, open: Boolean(opened), since: opened }
    const existing = registerByPlace.get(register.location_id)
    if (!existing || (next.open && !existing.open)) registerByPlace.set(register.location_id, next)
  }
  const revenue = new Map<string, number>()
  const bills = new Map<string, number>()
  const yesterday = new Map<string, number>()
  for (const order of input.orders) {
    if (order.status !== "completed" || !order.location_id) continue
    const when = zonedParts(order.created_at, input.zone)
    const total = Number(order.total)
    if (when.day === input.today) {
      revenue.set(order.location_id, (revenue.get(order.location_id) ?? 0) + total)
      bills.set(order.location_id, (bills.get(order.location_id) ?? 0) + 1)
    } else if (when.day === input.yesterday) {
      yesterday.set(order.location_id, (yesterday.get(order.location_id) ?? 0) + total)
    }
  }
  const locations = input.places.map((place) => {
    const register = registerByPlace.get(place.id) ?? null
    return {
      id: place.id,
      name: place.name,
      open: Boolean(register?.open),
      register: register?.name ?? null,
      registerId: register?.id ?? null,
      since: register?.since ? clockInZone(register.since, input.zone) : null,
      openHours: register?.since ? hoursOpen(register.since) : null,
      revenue: revenue.get(place.id) ?? 0,
      bills: bills.get(place.id) ?? 0,
      yesterday: yesterday.get(place.id) ?? 0,
    }
  })
  return { open, closed, locations }
}

export function hoursOpen(openedAt: string) {
  const elapsed = Date.now() - Date.parse(openedAt)
  if (!Number.isFinite(elapsed) || elapsed < 0) return 0
  return Math.floor(elapsed / 3600000)
}

export function clockInZone(value: string, timeZone: string) {
  const date = new Date(value)
  const options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" }
  try {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(date)
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "Indian/Maldives" }).format(date)
  }
}

export function countStock(input: {
  products: { id: string; reorder_level: number; track_inventory: boolean; product_type: string; status: string }[]
  balances: { product_id: string; location_id: string; quantity: number }[]
  shipments: { status: string; stage: string; location_id: string | null; direction: string }[]
  locationIds: string[] | null
}) {
  const places = input.locationIds ? new Set(input.locationIds) : null
  const onHand = new Map<string, number>()
  for (const balance of input.balances) {
    if (places && !places.has(balance.location_id)) continue
    onHand.set(balance.product_id, (onHand.get(balance.product_id) ?? 0) + Number(balance.quantity))
  }
  let low = 0
  for (const product of input.products) {
    if (!product.track_inventory || product.status !== "active") continue
    if (product.product_type !== "standard" && product.product_type !== "variant") continue
    const reorder = Number(product.reorder_level)
    if (reorder <= 0) continue
    if ((onHand.get(product.id) ?? 0) <= reorder) low += 1
  }
  let inTransit = 0
  let ready = 0
  let drafts = 0
  for (const shipment of input.shipments) {
    if (shipment.direction !== "inbound") continue
    if (shipment.status === "cancelled" || shipment.status === "delivered") continue
    if (places && (!shipment.location_id || !places.has(shipment.location_id))) continue
    if (shipment.stage === "draft_order") {
      drafts += 1
      continue
    }
    if (readyStages.has(shipment.stage)) {
      ready += 1
      continue
    }
    if (shipment.status === "in_transit") inTransit += 1
  }
  return { low, inTransit, ready, drafts }
}

export function zonedParts(value: string | number, timeZone: string) {
  const date = new Date(value)
  let zone = timeZone || "Indian/Maldives"
  try {
    Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(date)
  } catch {
    zone = "Indian/Maldives"
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    weekday: "long",
  }).formatToParts(date)
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? ""
  let hour = Number(read("hour"))
  if (!Number.isFinite(hour) || hour === 24) hour = 0
  hour = Math.min(23, Math.max(0, hour))
  return {
    day: `${read("year")}-${read("month")}-${read("day")}`,
    hour,
    weekday: read("weekday") || "day",
  }
}

export function shiftDay(day: string, amount: number) {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function dayLabel(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
}

export function greetingFor(hour: number, name: string) {
  const part = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"
  return `Good ${part}, ${name}`
}

export function firstName(display: string, email: string) {
  const fromName = display.trim().split(/\s+/)[0]
  if (fromName) return fromName
  const local = email.split("@")[0]?.trim()
  if (!local) return "there"
  return local.charAt(0).toUpperCase() + local.slice(1)
}

export function runningTotals(buckets: number[], lastHour: number | null) {
  let sum = 0
  return buckets.map((value, hour) => {
    sum += value
    if (lastHour != null && hour > lastHour) return null
    return sum
  })
}

export function sumThrough(buckets: number[], hour: number) {
  return buckets.slice(0, hour + 1).reduce((sum, value) => sum + value, 0)
}

export function hourTick(hour: number) {
  if (hour === 6) return "by 6 am"
  if (hour === 12) return "by 12 pm"
  if (hour === 18) return "by 6 pm"
  if (hour === 23) return "by midnight"
  return ""
}

export function hourName(hour: number) {
  if (hour === 0) return "12 am"
  if (hour < 12) return `${hour} am`
  if (hour === 12) return "12 pm"
  return `${hour - 12} pm`
}

export function formatMoney(value: number, currency: string) {
  const amount = Number.isFinite(value) ? value : 0
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "MVR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "MVR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  }
}

export function formatCount(value: number) {
  const amount = Number.isFinite(value) ? value : 0
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount)
}

export function axisTick(value: number) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return ""
  const abs = Math.abs(amount)
  if (abs >= 1000) {
    const compact = amount / 1000
    const digits = Math.abs(compact) >= 10 || Number.isInteger(compact) ? 0 : 1
    return `${compact.toFixed(digits)}K`
  }
  return String(Math.round(amount))
}

export function chartCeiling(values: number[]) {
  const high = Math.max(0, ...values.filter((value) => Number.isFinite(value)))
  if (high <= 0) return 4
  const power = 10 ** Math.floor(Math.log10(high))
  const step = high / power
  const nice = step <= 1 ? 1 : step <= 2 ? 2 : step <= 5 ? 5 : 10
  return nice * power
}
