import type { Metadata } from "next"
import { Suspense } from "react"
import { connection } from "next/server"

import { ThemeStoreBrowse, ThemeStoreShell } from "@/components/themes/theme-store"
import { currentDeskPath } from "@/lib/auth/session"
import { createClient } from "@/lib/supabase/server"
import { parseMarketplaceThemes } from "@/lib/themes/marketplace"

export const metadata: Metadata = {
  title: "Browse all themes · Comera",
  description: "Browse free and paid website templates for Comera stores.",
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ price?: string; business?: string }>
}) {
  return (
    <Suspense fallback={<ThemeStoreShell>{null}</ThemeStoreShell>}>
      <BrowsePage searchParams={searchParams} />
    </Suspense>
  )
}

async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<{ price?: string; business?: string }>
}) {
  await connection()
  const [{ price, business }, deskHref, supabase] = await Promise.all([
    searchParams,
    currentDeskPath(),
    createClient(),
  ])
  const catalog = await supabase.rpc("theme_marketplace")
  return (
    <ThemeStoreShell deskHref={deskHref}>
      <ThemeStoreBrowse themes={parseMarketplaceThemes(catalog.data)} price={price} business={business} />
    </ThemeStoreShell>
  )
}
