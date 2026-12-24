"use client"

import { AnalyticsKpi } from "@/components/analytics/analytics-kpis"
import { RankedDesk, type RankedRow } from "@/components/analytics/ranked-desk"
import { formatMoney } from "@/lib/home-analytics"

export function CustomersDesk({
  rows,
  mix,
  currency,
  crmBase,
}: {
  rows: RankedRow[]
  mix: {
    named_customers: number
    walk_in_tickets: number
    new_customers: number
    returning_customers: number
    avg_ticket: number
  }
  currency: string
  crmBase: string
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <AnalyticsKpi label="Named customers" value={String(mix.named_customers)} current={mix.named_customers} />
        <AnalyticsKpi label="New customers" value={String(mix.new_customers)} current={mix.new_customers} />
        <AnalyticsKpi label="Returning customers" value={String(mix.returning_customers)} current={mix.returning_customers} />
        <AnalyticsKpi label="Walk-in sales" value={String(mix.walk_in_tickets)} current={mix.walk_in_tickets} />
        <AnalyticsKpi label="Average ticket" value={formatMoney(mix.avg_ticket, currency)} current={mix.avg_ticket} />
      </div>
      <RankedDesk rows={rows} currency={currency} noun="Customer" csvName="customer-analytics.csv" customerLinks={{ base: crmBase }} />
    </div>
  )
}
