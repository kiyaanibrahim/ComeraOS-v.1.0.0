import { shiftDay, zonedParts } from "@/lib/home-analytics"

export type AnalyticsSearch = {
  from?: string
  to?: string
  location?: string
}

export type AnalyticsRange = {
  from: string
  to: string
  location: string | null
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function todayInZone(timeZone: string) {
  return zonedParts(Date.now(), timeZone).day
}

export function defaultAnalyticsRange(timeZone: string): AnalyticsRange {
  const to = todayInZone(timeZone)
  return { from: shiftDay(to, -29), to, location: null }
}

export function parseAnalyticsRange(search: AnalyticsSearch, timeZone: string): AnalyticsRange {
  const fallback = defaultAnalyticsRange(timeZone)
  const from = search.from && dayPattern.test(search.from) ? search.from : fallback.from
  const to = search.to && dayPattern.test(search.to) ? search.to : fallback.to
  const ordered = from <= to ? { from, to } : { from: to, to: from }
  const location = search.location && uuidPattern.test(search.location) ? search.location : null
  return { ...ordered, location }
}

export function analyticsQuery(range: AnalyticsRange) {
  const params = new URLSearchParams()
  params.set("from", range.from)
  params.set("to", range.to)
  if (range.location) params.set("location", range.location)
  return params.toString()
}

export function rangeLabel(from: string, to: string) {
  const format = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    })
  return `${format(from)} – ${format(to)}`
}

export function priorRangeLabel(from: string, to: string) {
  const days = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000) + 1
  const priorTo = shiftDay(from, -1)
  const priorFrom = shiftDay(priorTo, -(days - 1))
  return rangeLabel(priorFrom, priorTo)
}
