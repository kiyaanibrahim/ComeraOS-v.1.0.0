"use client"

import { useEffect, useState } from "react"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type Campaign = { id: string; name: string; utm_source: string; utm_medium: string; utm_campaign: string }

export function MarketingCampaigns({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Campaigns" description="UTM links for storefront traffic.">
      {({ business, supabase }) => <CampaignBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function CampaignBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [rows, setRows] = useState<Campaign[]>([])
  const [slug, setSlug] = useState(business.slug)
  const [name, setName] = useState("")
  const [source, setSource] = useState("instagram")
  const [medium, setMedium] = useState("social")
  const [campaign, setCampaign] = useState("")

  async function reload() {
    const [campaignResult, store] = await Promise.all([
      supabase.from("storefront_campaigns").select("id, name, utm_source, utm_medium, utm_campaign").eq("business_id", business.id).order("created_at", { ascending: false }),
      supabase.from("storefronts").select("slug").eq("business_id", business.id).maybeSingle(),
    ])
    setRows((campaignResult.data ?? []) as Campaign[])
    if (store.data?.slug) setSlug(store.data.slug)
  }

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      supabase.from("storefront_campaigns").select("id, name, utm_source, utm_medium, utm_campaign").eq("business_id", business.id).order("created_at", { ascending: false }),
      supabase.from("storefronts").select("slug").eq("business_id", business.id).maybeSingle(),
    ]).then(([campaignResult, store]) => {
      if (cancelled) return
      setRows((campaignResult.data ?? []) as Campaign[])
      if (store.data?.slug) setSlug(store.data.slug)
    })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase])

  return (
    <div className="grid gap-4">
      <form
        className="grid gap-2 md:grid-cols-5"
        onSubmit={async (event) => {
          event.preventDefault()
          await supabase.from("storefront_campaigns").insert({
            business_id: business.id,
            name,
            utm_source: source,
            utm_medium: medium,
            utm_campaign: campaign || name,
          })
          setName("")
          await reload()
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Campaign name" />
        <Input value={source} onChange={(event) => setSource(event.target.value)} placeholder="utm_source" />
        <Input value={medium} onChange={(event) => setMedium(event.target.value)} placeholder="utm_medium" />
        <Input value={campaign} onChange={(event) => setCampaign(event.target.value)} placeholder="utm_campaign" />
        <Button type="submit">Add campaign</Button>
      </form>
      {rows.map((row) => {
        const href = `/s/${slug}?utm_source=${encodeURIComponent(row.utm_source)}&utm_medium=${encodeURIComponent(row.utm_medium)}&utm_campaign=${encodeURIComponent(row.utm_campaign)}`
        return (
          <div key={row.id} className="grid gap-1 rounded-lg border px-3 py-2 text-sm">
            <p className="font-medium">{row.name}</p>
            <a className="underline" href={href}>
              {href}
            </a>
          </div>
        )
      })}
    </div>
  )
}
