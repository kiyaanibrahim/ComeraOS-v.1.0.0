import { Suspense } from "react"

import { BusinessPortfolio } from "@/components/business-portfolio"
import { DashboardSkeleton } from "@/components/ui/skeleton"
import { parsePortfolioSnapshot } from "@/lib/portfolio-snapshot"
import { createClient } from "@/lib/supabase/server"
import { connection } from "next/server"

export default function BusinessesPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>
}) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <BusinessesContent searchParams={searchParams} />
    </Suspense>
  )
}

async function BusinessesContent({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>
}) {
  const params = await searchParams
  await connection()
  const supabase = await createClient()
  const [{ data: claims }, snapshot] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("portfolio_snapshot"),
  ])
  const initial = snapshot.error ? null : parsePortfolioSnapshot(snapshot.data)
  return (
    <BusinessPortfolio
      initialSetupId={params.setup ?? null}
      initialUserId={typeof claims?.claims?.sub === "string" ? claims.claims.sub : null}
      initialSnapshot={initial}
      initialError={snapshot.error?.message ?? (initial ? null : "Couldn't load companies.")}
    />
  )
}
