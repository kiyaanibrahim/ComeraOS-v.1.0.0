"use client"

import { ChevronDownIcon, ChevronUpIcon } from "lucide-react"

import { trendTone } from "@/components/analytics/status-badge"
import { percentChange } from "@/lib/stat-series"
import { cn } from "@/lib/utils"

export function AnalyticsDelta({
  current,
  prior,
  invert = false,
}: {
  current: number
  prior: number
  invert?: boolean
}) {
  const delta = percentChange(current, prior)
  const flat = current === prior || (delta != null && Math.abs(delta) < 0.05)
  if (flat) return <span className="text-sm text-muted-foreground">No change</span>
  const direction = current < prior ? -1 : 1
  const tone = trendTone(direction, invert)
  const Icon = direction < 0 ? ChevronDownIcon : ChevronUpIcon
  const color = tone === "positive" ? "text-positive" : tone === "negative" ? "text-destructive" : "text-muted-foreground"
  const text = delta == null ? "" : `${Math.abs(delta).toFixed(Math.abs(delta) % 1 === 0 ? 0 : 1)}%`
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm font-medium tabular-nums", color)}>
      <Icon className="size-3.5" />
      {text}
    </span>
  )
}

export function AnalyticsKpi({
  label,
  value,
  current,
  prior,
  invert,
  active,
  onSelect,
}: {
  label: string
  value: string
  current: number
  prior?: number
  invert?: boolean
  active?: boolean
  onSelect?: () => void
}) {
  const body = (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-2 flex items-end justify-between gap-3">
        <p className="font-heading text-2xl font-medium tracking-tight tabular-nums">{value}</p>
        {prior == null ? null : <AnalyticsDelta current={current} prior={prior} invert={invert} />}
      </div>
    </>
  )
  const className = cn(
    "rounded-xl bg-card p-4 text-left ring-1 ring-foreground/10",
    active && "ring-2 ring-primary",
    onSelect && "transition-colors hover:bg-muted/40",
  )
  if (!onSelect) return <div className={className}>{body}</div>
  return (
    <button type="button" className={className} onClick={onSelect}>
      {body}
    </button>
  )
}
