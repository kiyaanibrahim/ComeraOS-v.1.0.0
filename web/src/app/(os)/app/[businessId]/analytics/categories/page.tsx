import { Suspense } from "react"

import { AnalyticsScreen } from "@/components/analytics/analytics-screen"
import { PageSkeleton } from "@/components/ui/skeleton"
import type { AnalyticsSearch } from "@/lib/analytics-range"

export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>
  searchParams: Promise<AnalyticsSearch>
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
  searchParams: Promise<AnalyticsSearch>
}) {
  const { businessId } = await params
  const search = await searchParams
  return <AnalyticsScreen businessKey={businessId} search={search} view="categories" />
}
