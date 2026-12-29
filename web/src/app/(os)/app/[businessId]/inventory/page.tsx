import { Suspense } from "react"

import { InventoryDesk } from "@/components/inventory/inventory-desk"
import { PageSkeleton } from "@/components/ui/skeleton"
import { loadInventoryCatalog } from "@/lib/desk-load"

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
  const initial = await loadInventoryCatalog(businessId)
  return <InventoryDesk businessKey={businessId} initial={initial} />
}
