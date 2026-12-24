"use client"

import { usePathname, useRouter } from "next/navigation"

import { AnalyticsRangePicker } from "@/components/analytics/analytics-range-picker"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { analyticsQuery, type AnalyticsRange } from "@/lib/analytics-range"

export function AnalyticsFilters({
  range,
  today,
  places,
}: {
  range: AnalyticsRange
  today: string
  places: { id: string; name: string }[]
}) {
  const router = useRouter()
  const pathname = usePathname()

  function push(next: AnalyticsRange) {
    router.push(`${pathname}?${analyticsQuery(next)}`)
  }

  const outletItems = {
    all: "All outlets",
    ...Object.fromEntries(places.map((place) => [place.id, place.name])),
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <AnalyticsRangePicker
        from={range.from}
        to={range.to}
        today={today}
        onChange={(next) => push({ ...range, ...next })}
      />
      <Select
        value={range.location ?? "all"}
        items={outletItems}
        onValueChange={(value) => {
          if (!value) return
          push({ ...range, location: value === "all" ? null : value })
        }}
      >
        <SelectTrigger className="w-[180px]">
          <SelectValue placeholder="All outlets" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All outlets</SelectItem>
          {places.map((place) => (
            <SelectItem key={place.id} value={place.id}>
              {place.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
