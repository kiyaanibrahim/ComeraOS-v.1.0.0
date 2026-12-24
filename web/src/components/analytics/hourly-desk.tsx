"use client"

import { Bar, BarChart, XAxis, YAxis } from "recharts"

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { formatMoney, hourName } from "@/lib/home-analytics"

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

export function HourlyDesk({
  hourly,
  heatmap,
  currency,
}: {
  hourly: { hour: number; sales: number; tickets: number }[]
  heatmap: { weekday: number; hour: number; sales: number; tickets: number }[]
  currency: string
}) {
  const config = { sales: { label: "Sales", color: "var(--chart-1)" } } satisfies ChartConfig
  const peak = Math.max(0, ...heatmap.map((cell) => cell.sales))
  const chart = hourly.map((row) => ({ label: hourName(row.hour), sales: row.sales, tickets: row.tickets }))

  return (
    <div className="flex flex-col gap-4">
      <div className="h-64 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
        <ChartContainer config={config} className="aspect-auto h-full w-full">
          <BarChart data={chart} margin={{ left: 8, right: 8, top: 8, bottom: 0 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} interval={2} />
            <YAxis tickLine={false} axisLine={false} width={40} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="sales" fill="var(--color-sales)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
      </div>
      <div className="overflow-x-auto rounded-xl bg-card p-3 ring-1 ring-foreground/10">
        <div className="grid min-w-[720px] grid-cols-[48px_repeat(24,minmax(0,1fr))] gap-1 text-[10px]">
          <div />
          {Array.from({ length: 24 }, (_, hour) => (
            <div key={hour} className="text-center text-muted-foreground">
              {hour}
            </div>
          ))}
          {weekdays.map((label, index) => (
            <div key={label} className="contents">
              <div className="flex items-center text-muted-foreground">{label}</div>
              {Array.from({ length: 24 }, (_, hour) => {
                const cell = heatmap.find((item) => item.weekday === index + 1 && item.hour === hour)
                const sales = cell?.sales ?? 0
                const intensity = peak <= 0 ? 0 : sales / peak
                return (
                  <div
                    key={`${label}-${hour}`}
                    title={`${label} ${hourName(hour)} · ${formatMoney(sales, currency)} · ${cell?.tickets ?? 0} sales`}
                    className="aspect-square rounded-sm"
                    style={{ background: `color-mix(in oklch, var(--chart-1) ${Math.round(intensity * 100)}%, transparent)` }}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
