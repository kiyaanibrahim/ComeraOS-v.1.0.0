"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { money } from "@/lib/flow/format"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

export function MarketingOverview({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Marketing" description="Storefront, CMS, and online sales.">
      {({ business, supabase }) => <OverviewBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function OverviewBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [store, setStore] = useState<{ slug: string; status: string; title: string } | null>(null)
  const [theme, setTheme] = useState<string>("")
  const [orders, setOrders] = useState<{ number: string; total: number }[]>([])

  useEffect(() => {
    void Promise.all([
      supabase.from("storefronts").select("slug, status, title, published_theme_id").eq("business_id", business.id).maybeSingle(),
      supabase.from("orders").select("number, total").eq("business_id", business.id).eq("source", "online").order("created_at", { ascending: false }).limit(5),
    ]).then(async ([storeResult, orderResult]) => {
      setStore(storeResult.data)
      setOrders((orderResult.data ?? []) as { number: string; total: number }[])
      if (storeResult.data?.published_theme_id) {
        const themeResult = await supabase.from("storefront_themes").select("name").eq("id", storeResult.data.published_theme_id).maybeSingle()
        setTheme(themeResult.data?.name ?? "")
      }
    })
  }, [business.id, supabase])

  const href = store ? `/s/${store.slug}` : ""

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardContent className="grid gap-3">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Storefront</p>
          <p className="text-lg font-medium">{store?.title || business.name}</p>
          <p className="text-sm text-muted-foreground">
            {store?.status === "published" ? "Published" : store?.status === "password" ? "Password protected" : "Draft"} · {theme || "No theme yet"}
          </p>
          {href ? (
            <a className="text-sm underline" href={href} target="_blank" rel="noreferrer">
              {href}
            </a>
          ) : null}
          <div className="flex gap-2">
            <Button render={<Link href={`/app/${business.slug}/marketing/editor`} />}>Customize</Button>
            <Button variant="outline" render={<Link href={`/app/${business.slug}/marketing/themes`} />}>
              Your themes
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="grid gap-3">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Recent online sales</p>
          {orders.length === 0 ? <p className="text-sm text-muted-foreground">No online orders yet.</p> : null}
          {orders.map((order) => (
            <div key={order.number} className="flex justify-between text-sm">
              <span>{order.number}</span>
              <span>{money(Number(order.total), business.currency)}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
