import { defaultBusinessTimezone } from "@/lib/business-locale"

export function resolveTimeZone(timeZone: string | null | undefined) {
  const zone = timeZone?.trim() || defaultBusinessTimezone
  try {
    Intl.DateTimeFormat(undefined, { timeZone: zone })
    return zone
  } catch {
    return defaultBusinessTimezone
  }
}

export function formatInZone(
  value: string | null | undefined,
  timeZone: string | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  },
  locale = "en-GB",
) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: resolveTimeZone(timeZone) }).format(date)
}

export function dayInZone(value: string | Date, timeZone: string | null | undefined) {
  const date = typeof value === "string" ? new Date(value) : value
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: resolveTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? ""
  return `${read("year")}-${read("month")}-${read("day")}`
}

export function receiptStampInZone(soldAt: string, timeZone: string | null | undefined) {
  const sold = new Date(soldAt)
  if (Number.isNaN(sold.getTime())) return { date: "", time: "" }
  const zone = resolveTimeZone(timeZone)
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(sold)
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? ""
  return {
    date: `${read("day")}-${read("month")}-${read("year")}`,
    time: `${read("hour")}:${read("minute")}`,
  }
}
