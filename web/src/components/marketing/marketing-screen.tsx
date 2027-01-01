"use client"

import { useEffect, useState } from "react"

import { PosScreen } from "@/components/pos/pos-screen"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

export function MarketingScreen({
  businessKey,
  title,
  description,
  action,
  children,
}: {
  businessKey: string
  title: string
  description: string
  action?: React.ReactNode
  children: (ctx: { business: BusinessRecord; supabase: FlowClient }) => React.ReactNode
}) {
  return (
    <PosScreen businessKey={businessKey} title={title} description={description} action={action} scroll={false}>
      {({ business, supabase }) => (
        <Ready business={business} supabase={supabase}>
          {children}
        </Ready>
      )}
    </PosScreen>
  )
}

function Ready({
  business,
  supabase,
  children,
}: {
  business: BusinessRecord
  supabase: FlowClient
  children: (ctx: { business: BusinessRecord; supabase: FlowClient }) => React.ReactNode
}) {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void supabase.rpc("ensure_storefront", { p_business_id: business.id }).then((result) => {
      if (cancelled) return
      if (result.error) setError(result.error.message)
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase])

  if (!ready) return <p className="text-sm text-muted-foreground">Opening Marketing…</p>
  if (error) return <p className="text-sm text-destructive">{error}</p>
  return <>{children({ business, supabase })}</>
}
