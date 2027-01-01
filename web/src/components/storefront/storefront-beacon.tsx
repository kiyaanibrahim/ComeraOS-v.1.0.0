"use client"

import { useEffect } from "react"

import { createClient } from "@/lib/supabase/client"

export function StorefrontBeacon({ slug, path }: { slug: string; path: string }) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const supabase = createClient()
    void supabase.rpc("record_storefront_session", {
      p_slug: slug,
      p_path: path,
      p_referrer: document.referrer,
      p_utm_source: params.get("utm_source") ?? "",
      p_utm_medium: params.get("utm_medium") ?? "",
      p_utm_campaign: params.get("utm_campaign") ?? "",
    })
  }, [path, slug])
  return null
}
