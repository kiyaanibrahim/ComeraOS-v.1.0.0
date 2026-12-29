import { shiftDay, zonedParts } from "@/lib/home-analytics"
import type { ReportFilter } from "@/lib/reports/catalog"

export type ReportSearch = {
  from?: string
  to?: string
  day?: string
  location?: string
  category?: string
  brand?: string
  supplier?: string
  customer?: string
  user?: string
  stock?: string
  change?: string
  deleted?: string
  goodsFrom?: string
  goodsTo?: string
  status?: string
}

export type ReportRange = {
  from: string
  to: string
  day: string
  location: string | null
  category: string | null
  brand: string | null
  supplier: string | null
  customer: string | null
  user: string | null
  stock: string | null
  change: string | null
  deleted: boolean
  goodsFrom: string | null
  goodsTo: string | null
  status: string | null
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function todayInZone(timeZone: string) {
  return zonedParts(Date.now(), timeZone).day
}

function monthStart(day: string) {
  return `${day.slice(0, 8)}01`
}

function uuidOrNull(value: string | undefined) {
  return value && uuidPattern.test(value) ? value : null
}

export function parseReportRange(search: ReportSearch, timeZone: string): ReportRange {
  const today = todayInZone(timeZone)
  const day = search.day && dayPattern.test(search.day) ? search.day : today
  const from = search.from && dayPattern.test(search.from) ? search.from : monthStart(today)
  const to = search.to && dayPattern.test(search.to) ? search.to : today
  const ordered = from <= to ? { from, to } : { from: to, to: from }
  return {
    ...ordered,
    day,
    location: uuidOrNull(search.location),
    category: uuidOrNull(search.category),
    brand: uuidOrNull(search.brand),
    supplier: uuidOrNull(search.supplier),
    customer: uuidOrNull(search.customer),
    user: uuidOrNull(search.user),
    stock: search.stock?.trim() || null,
    change: search.change?.trim() || null,
    deleted: search.deleted === "1",
    goodsFrom: uuidOrNull(search.goodsFrom),
    goodsTo: uuidOrNull(search.goodsTo),
    status: search.status?.trim() || null,
  }
}

export function reportQuery(range: ReportRange, filter: ReportFilter) {
  const params = new URLSearchParams()
  if (filter === "day" || filter === "expired-from") params.set("day", range.day)
  if (filter === "range" || filter === "expiry") {
    params.set("from", range.from)
    params.set("to", range.to)
  }
  if (range.location) params.set("location", range.location)
  if (range.category) params.set("category", range.category)
  if (range.brand) params.set("brand", range.brand)
  if (range.supplier) params.set("supplier", range.supplier)
  if (range.customer) params.set("customer", range.customer)
  if (range.user) params.set("user", range.user)
  if (range.stock) params.set("stock", range.stock)
  if (range.change) params.set("change", range.change)
  if (range.deleted) params.set("deleted", "1")
  if (range.goodsFrom) params.set("goodsFrom", range.goodsFrom)
  if (range.goodsTo) params.set("goodsTo", range.goodsTo)
  if (range.status) params.set("status", range.status)
  return params.toString()
}

function zoneOffsetMs(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant)
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0")
  const asUtc = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour") % 24, read("minute"), read("second"))
  return asUtc - instant.getTime()
}

export function startOfZonedDay(day: string, timeZone: string) {
  const utcMidnight = new Date(`${day}T00:00:00.000Z`)
  return new Date(utcMidnight.getTime() - zoneOffsetMs(utcMidnight, timeZone))
}

export function zonedBounds(from: string, to: string, timeZone: string) {
  return {
    start: startOfZonedDay(from, timeZone).toISOString(),
    end: startOfZonedDay(shiftDay(to, 1), timeZone).toISOString(),
  }
}
