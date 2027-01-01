"use client"

import { useEffect, useMemo, useState } from "react"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { Card, CardContent } from "@/components/ui/card"
import { money } from "@/lib/flow/format"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

export function MarketingAnalytics({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Analytics" description="Storefront sessions, conversion, and online sales.">
      {({ business, supabase }) => <AnalyticsBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function AnalyticsBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [sessions, setSessions] = useState<{ path: string; utm_source: string; utm_campaign: string }[]>([])
  const [orders, setOrders] = useState<{ total: number; notes: string | null }[]>([])
  const [lines, setLines] = useState<{ description: string; quantity: number }[]>([])

  useEffect(() => {
    void Promise.all([
      supabase.from("storefront_sessions").select("path, utm_source, utm_campaign").eq("business_id", business.id).order("created_at", { ascending: false }).limit(500),
      supabase.from("orders").select("id, total, notes").eq("business_id", business.id).eq("source", "online"),
    ]).then(async ([sessionResult, orderResult]) => {
      setSessions((sessionResult.data ?? []) as { path: string; utm_source: string; utm_campaign: string }[])
      const orderRows = (orderResult.data ?? []) as { id: string; total: number; notes: string | null }[]
      setOrders(orderRows)
      if (orderRows.length === 0) {
        setLines([])
        return
      }
      const lineResult = await supabase
        .from("order_lines")
        .select("description, quantity")
        .eq("business_id", business.id)
        .in(
          "order_id",
          orderRows.map((row) => row.id),
        )
      setLines((lineResult.data ?? []) as { description: string; quantity: number }[])
    })
  }, [business.id, supabase])

  const sales = orders.reduce((sum, order) => sum + Number(order.total), 0)
  const conversion = sessions.length === 0 ? 0 : (orders.length / sessions.length) * 100
  const topPages = useMemo(() => rank(sessions.map((session) => session.path)), [sessions])
  const topProducts = useMemo(() => rank(lines.map((line) => line.description), lines.map((line) => Number(line.quantity))), [lines])
  const campaigns = useMemo(() => rank(sessions.map((session) => session.utm_campaign || session.utm_source || "Direct")), [sessions])

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="Sessions" value={String(sessions.length)} />
        <Stat label="Online orders" value={String(orders.length)} />
        <Stat label="Conversion" value={`${conversion.toFixed(1)}%`} />
        <Stat label="Online sales" value={money(sales, business.currency)} />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Rank title="Top pages" rows={topPages} />
        <Rank title="Top products" rows={topProducts} />
        <Rank title="Campaigns" rows={campaigns} />
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-xl font-medium">{value}</p>
      </CardContent>
    </Card>
  )
}

function Rank({ title, rows }: { title: string; rows: { label: string; count: number }[] }) {
  return (
    <Card>
      <CardContent className="grid gap-2">
        <p className="text-sm font-medium">{title}</p>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No data yet.</p> : null}
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between text-sm">
            <span>{row.label}</span>
            <span>{row.count}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function rank(labels: string[], weights?: number[]) {
  const counts = new Map<string, number>()
  labels.forEach((label, index) => {
    counts.set(label, (counts.get(label) ?? 0) + (weights?.[index] ?? 1))
  })
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
}
