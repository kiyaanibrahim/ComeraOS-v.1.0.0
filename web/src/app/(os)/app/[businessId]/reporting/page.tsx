import { Suspense } from "react"

import { ReportsList } from "@/components/reports/reports-list"
import { PageSkeleton } from "@/components/ui/skeleton"
import { reportBySlug } from "@/lib/reports/catalog"
import { loadReportsDesk } from "@/lib/reports/desk"
import type { ReportSearch } from "@/lib/reports/range"

type ReportsSearch = ReportSearch & { report?: string }

export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>
  searchParams: Promise<ReportsSearch>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Screen params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function Screen({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>
  searchParams: Promise<ReportsSearch>
}) {
  const { businessId } = await params
  const search = await searchParams
  const desk = await loadReportsDesk(businessId, search)
  if (!desk) return <p className="text-sm text-muted-foreground">This business is not available.</p>
  const openSlug = search.report && reportBySlug.has(search.report) ? search.report : undefined
  return <ReportsList desk={desk} openSlug={openSlug} />
}
