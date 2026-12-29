"use client"

import { useState } from "react"
import { Line, LineChart, XAxis, YAxis } from "recharts"

import { AnalyticsDelta, AnalyticsKpi } from "@/components/analytics/analytics-kpis"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { priorRangeLabel } from "@/lib/analytics-range"
import { axisTick, chartCeiling, dayLabel, formatMoney } from "@/lib/home-analytics"

type DailyPoint = {
  day: string
  revenue: number
  sales: number
  cost: number
  profit: number
  tax: number
  discount: number
  tickets: number
}

export type AnalyticsSummary = {
  revenue: number
  prior_revenue: number
  cost: number
  prior_cost: number
  profit: number
  prior_profit: number
  discount: number
  prior_discount: number
  tax: number
  prior_tax: number
  sales: number
  prior_sales: number
  tickets: number
  prior_tickets: number
  refund_bills: number
  prior_refund_bills: number
  refund_amount: number
  prior_refund_amount: number
  void_bills: number
  prior_void_bills: number
  avg_ticket: number
  prior_avg_ticket: number
  avg_daily_sales: number
  prior_avg_daily_sales: number
}

const seriesMeta = {
  revenue: { label: "Revenue (ex tax)", money: true },
  cost: { label: "Cost", money: true },
  profit: { label: "Profit", money: true },
  discount: { label: "Discounts", money: true },
  tax: { label: "Tax collected", money: true },
  sales: { label: "Sales (inc tax)", money: true },
  tickets: { label: "Sales count", money: false },
} as const

type SeriesKey = keyof typeof seriesMeta

export function SummaryDesk({
  summary,
  daily,
  currency,
  from,
  to,
}: {
  summary: AnalyticsSummary
  daily: DailyPoint[]
  currency: string
  from: string
  to: string
}) {
  const [series, setSeries] = useState<SeriesKey>("revenue")
  const money = (value: number) => formatMoney(value, currency)
  const meta = seriesMeta[series]
  const current = Number(summary[series])
  const prior = Number(summary[`prior_${series}`])
  const chartData = daily.map((point) => ({
    label: dayLabel(point.day),
    value: Number(point[series]),
  }))
  const peak = chartCeiling(chartData.map((point) => point.value))
  const config = { value: { label: meta.label, color: "var(--chart-1)" } } satisfies ChartConfig

  const cards: {
    key?: SeriesKey
    label: string
    value: string
    current: number
    prior: number
    invert?: boolean
  }[] = [
    { key: "revenue", label: "Revenue (ex tax)", value: money(summary.revenue), current: summary.revenue, prior: summary.prior_revenue },
    { key: "cost", label: "Cost", value: money(summary.cost), current: summary.cost, prior: summary.prior_cost, invert: true },
    { key: "profit", label: "Profit", value: money(summary.profit), current: summary.profit, prior: summary.prior_profit },
    { key: "discount", label: "Discounts", value: money(summary.discount), current: summary.discount, prior: summary.prior_discount, invert: true },
    { key: "tax", label: "Tax collected", value: money(summary.tax), current: summary.tax, prior: summary.prior_tax },
    { key: "sales", label: "Sales (inc tax)", value: money(summary.sales), current: summary.sales, prior: summary.prior_sales },
    { key: "tickets", label: "Sales count", value: String(summary.tickets), current: summary.tickets, prior: summary.prior_tickets },
    { label: "Refund bills", value: String(summary.refund_bills), current: summary.refund_bills, prior: summary.prior_refund_bills, invert: true },
    { label: "Void bills", value: String(summary.void_bills), current: summary.void_bills, prior: summary.prior_void_bills, invert: true },
    { label: "Average ticket", value: money(summary.avg_ticket), current: summary.avg_ticket, prior: summary.prior_avg_ticket },
    { label: "Average daily sales", value: money(summary.avg_daily_sales), current: summary.avg_daily_sales, prior: summary.prior_avg_daily_sales },
    { label: "Refund amount", value: money(summary.refund_amount), current: summary.refund_amount, prior: summary.prior_refund_amount, invert: true },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{meta.label}</p>
        <div className="flex flex-wrap items-end gap-3">
          <p className="font-heading text-3xl font-medium tracking-tight tabular-nums">
            {meta.money ? money(current) : current}
          </p>
          <AnalyticsDelta current={current} prior={prior} invert={series === "cost" || series === "discount"} />
          <p className="text-sm text-muted-foreground">{priorRangeLabel(from, to)}</p>
        </div>
      </div>
      <div className="h-64 rounded-xl bg-foreground/5 p-3">
        <ChartContainer config={config} className="aspect-auto h-full w-full">
          <LineChart data={chartData} margin={{ left: 8, right: 8, top: 8, bottom: 0 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} width={40} domain={[0, peak]} tickFormatter={axisTick} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Line type="monotone" dataKey="value" stroke="var(--color-value)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ChartContainer>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <AnalyticsKpi
            key={card.label}
            label={card.label}
            value={card.value}
            current={card.current}
            prior={card.prior}
            invert={card.invert}
            active={card.key === series}
            onSelect={card.key ? () => setSeries(card.key!) : undefined}
          />
        ))}
      </div>
    </div>
  )
}
