import type { Metadata } from "next"
import { Suspense } from "react"
import { connection } from "next/server"

import { ThemeStoreHome, ThemeStoreShell } from "@/components/themes/theme-store"
import { currentDeskPath } from "@/lib/auth/session"
import { createClient } from "@/lib/supabase/server"
import { parseMarketplaceThemes } from "@/lib/themes/marketplace"

export const metadata: Metadata = {
  title: "Storefront Templates - Free and Paid Themes for Your Comera Store",
  description: "Look for a design with the features you need most, then customize from there.",
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ business?: string }>
}) {
  return (
    <Suspense fallback={<ThemeStoreShell>{null}</ThemeStoreShell>}>
      <ThemeStorePage searchParams={searchParams} />
    </Suspense>
  )
}

async function ThemeStorePage({
  searchParams,
}: {
  searchParams: Promise<{ business?: string }>
}) {
  await connection()
  const [{ business }, deskHref, supabase] = await Promise.all([
    searchParams,
    currentDeskPath(),
    createClient(),
  ])
  const catalog = await supabase.rpc("theme_marketplace")
  return (
    <ThemeStoreShell deskHref={deskHref}>
      <ThemeStoreHome themes={parseMarketplaceThemes(catalog.data)} business={business} />
    </ThemeStoreShell>
  )
}
