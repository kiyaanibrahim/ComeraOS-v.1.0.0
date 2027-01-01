import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { connection } from "next/server"

import { ThemeStoreDetail, ThemeStoreShell } from "@/components/themes/theme-store"
import { currentDeskPath } from "@/lib/auth/session"
import { createClient } from "@/lib/supabase/server"
import { parseMarketplaceTheme, parseMarketplaceThemes } from "@/lib/themes/marketplace"

export const metadata: Metadata = {
  title: "Theme · Comera Theme Store",
  description: "A Comera storefront theme you can add, customize, and publish.",
}

export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ business?: string }>
}) {
  return (
    <Suspense fallback={<ThemeStoreShell>{null}</ThemeStoreShell>}>
      <ThemeDetailPage params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function ThemeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ business?: string }>
}) {
  await connection()
  const [{ slug }, { business }, deskHref, supabase] = await Promise.all([
    params,
    searchParams,
    currentDeskPath(),
    createClient(),
  ])
  const [result, catalog] = await Promise.all([
    supabase.rpc("theme_marketplace_theme", { p_slug: slug }),
    supabase.rpc("theme_marketplace"),
  ])
  const theme = parseMarketplaceTheme(result.data)
  if (!theme) notFound()

  return (
    <ThemeStoreShell deskHref={deskHref}>
      <ThemeStoreDetail theme={theme} themes={parseMarketplaceThemes(catalog.data)} business={business} />
    </ThemeStoreShell>
  )
}
