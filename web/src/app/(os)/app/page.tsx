import { Suspense } from "react"

import { BusinessPortfolio } from "@/components/business-portfolio"
import { DashboardSkeleton } from "@/components/ui/skeleton"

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
  return <BusinessPortfolio initialSetupId={params.setup ?? null} />
}
