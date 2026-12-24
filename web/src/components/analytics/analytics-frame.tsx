import type { ReactNode } from "react"

import { AnalyticsFilters } from "@/components/analytics/analytics-filters"
import { todayInZone, type AnalyticsRange } from "@/lib/analytics-range"

export function AnalyticsFrame({
  title,
  description,
  range,
  timezone,
  places,
  children,
}: {
  title: string
  description: string
  range: AnalyticsRange
  timezone: string
  places: { id: string; name: string }[]
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-xl font-medium tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <AnalyticsFilters range={range} today={todayInZone(timezone)} places={places} />
      </div>
      {children}
    </div>
  )
}

export function AnalyticsMissing() {
  return <p className="text-sm text-muted-foreground">This business isn't available on your account.</p>
}

export function AnalyticsError({ message }: { message: string }) {
  return <p className="text-sm text-destructive">{message}</p>
}
