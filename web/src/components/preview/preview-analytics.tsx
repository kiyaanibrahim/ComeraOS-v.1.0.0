import { AnalyticsFrame } from "@/components/analytics/analytics-frame"
import { SummaryDesk } from "@/components/analytics/summary-desk"
import { previewAnalyticsSummary, previewLocations, previewRecord } from "@/lib/preview/fixtures"

export function PreviewAnalytics() {
  const data = previewAnalyticsSummary()
  const from = data.daily[0]?.day ?? "2026-12-01"
  const to = data.daily[data.daily.length - 1]?.day ?? "2026-12-30"
  return (
    <AnalyticsFrame
      title="Summary"
      description="Revenue, profit, and sales for this business."
      range={{ from, to, location: null }}
      timezone={previewRecord.timezone}
      places={previewLocations.filter((place) => place.kind === "store").map((place) => ({ id: place.id, name: place.name }))}
    >
      <SummaryDesk summary={data.summary} daily={data.daily} currency={previewRecord.currency} from={from} to={to} />
    </AnalyticsFrame>
  )
}
