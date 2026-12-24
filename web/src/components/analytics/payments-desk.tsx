"use client"

import { Line, LineChart, XAxis, YAxis } from "recharts"

import { AnalyticsKpi } from "@/components/analytics/analytics-kpis"
import { RankedDesk, type RankedRow } from "@/components/analytics/ranked-desk"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { axisTick, chartCeiling, dayLabel, formatMoney } from "@/lib/home-analytics"

export type PaymentDailyPoint = {
  day: string
  collected: number
  refunded: number
  net: number
  payments: number
}

function methodLabel(name: string) {
  if (name === "on_account" || name === "on account") return "On account"
  if (name === "bank_transfer" || name === "bank transfer") return "Bank transfer"
  return name
}

export function PaymentsDesk({
  rows,
  daily,
  currency,
}: {
  rows: RankedRow[]
  daily: PaymentDailyPoint[]
  currency: string
}) {
  const money = (value: number) => formatMoney(value, currency)
  const labeled = rows.map((row) => ({ ...row, name: methodLabel(row.name) }))
  const collected = labeled.reduce((sum, row) => sum + row.profit, 0)
  const refunded = labeled.reduce((sum, row) => sum + row.cost, 0)
  const net = labeled.reduce((sum, row) => sum + row.sales, 0)
  const onAccount = labeled.find((row) => row.name === "On account")?.sales ?? 0
  const chartData = daily.map((point) => ({
    label: dayLabel(point.day),
    value: point.collected,
  }))
  const peak = chartCeiling(chartData.map((point) => point.value))
  const config = { value: { label: "Collected", color: "var(--chart-1)" } } satisfies ChartConfig

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AnalyticsKpi label="Collected" value={money(collected)} current={collected} />
        <AnalyticsKpi label="Refunded" value={money(refunded)} current={refunded} />
        <AnalyticsKpi label="Net" value={money(net)} current={net} />
        <AnalyticsKpi label="On account" value={money(onAccount)} current={onAccount} />
      </div>
      <div className="h-64 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
        <p className="mb-2 text-sm text-muted-foreground">Daily collections</p>
        <ChartContainer config={config} className="aspect-auto h-[calc(100%-1.5rem)] w-full">
          <LineChart data={chartData} margin={{ left: 8, right: 8, top: 8, bottom: 0 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} width={40} domain={[0, peak]} tickFormatter={axisTick} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Line type="monotone" dataKey="value" stroke="var(--color-value)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ChartContainer>
      </div>
      <RankedDesk rows={labeled} currency={currency} noun="Method" csvName="payment-analytics.csv" paymentMode />
    </div>
  )
}
