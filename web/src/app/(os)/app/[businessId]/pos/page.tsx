import { Suspense } from "react"

import { PosDesk } from "@/components/pos/pos-desk"
import { PageSkeleton } from "@/components/ui/skeleton"
import { loadPosCatalog } from "@/lib/desk-load"

export default function Page({
  params,
}: {
  params: Promise<{ businessId: string }>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Desk params={params} />
    </Suspense>
  )
}

async function Desk({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params
  const initial = await loadPosCatalog(businessId)
  return <PosDesk businessKey={businessId} initial={initial} />
}
