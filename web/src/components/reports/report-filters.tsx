"use client"

import { usePathname, useRouter } from "next/navigation"

import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { ReportFilter } from "@/lib/reports/catalog"
import { reportQuery, type ReportRange } from "@/lib/reports/range"

export function ReportFilters({
  filter,
  range,
  places,
}: {
  filter: ReportFilter
  range: ReportRange
  places: { id: string; name: string }[]
}) {
  const router = useRouter()
  const pathname = usePathname()

  function push(next: ReportRange) {
    const query = reportQuery(next, filter)
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  const outletItems = {
    all: "All outlets",
    ...Object.fromEntries(places.map((place) => [place.id, place.name])),
  }

  return (
    <div className="flex flex-wrap items-end justify-end gap-2">
      {filter === "day" ? (
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Date
          <Input type="date" value={range.day} onChange={(event) => push({ ...range, day: event.target.value })} />
        </label>
      ) : null}
      {filter === "range" || filter === "expiry" ? (
        <>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            From
            <Input type="date" value={range.from} onChange={(event) => push({ ...range, from: event.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            To
            <Input type="date" value={range.to} onChange={(event) => push({ ...range, to: event.target.value })} />
          </label>
        </>
      ) : null}
      {filter !== "snapshot" || places.length > 0 ? (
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
      ) : null}
    </div>
  )
}
