import { Suspense } from "react"
import { notFound } from "next/navigation"

import { PreviewAppPage } from "@/components/preview/preview-app-page"
import { PageSkeleton } from "@/components/ui/skeleton"
import { previewRecord, previewSlug } from "@/lib/preview/fixtures"

export default function PreviewDeskPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; desk?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Desk params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function Desk({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; desk?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { businessId, desk } = await params
  if (businessId !== previewSlug && businessId !== previewRecord.id) notFound()
  return <PreviewAppPage businessId={previewSlug} desk={desk ?? []} searchParams={searchParams} />
}
