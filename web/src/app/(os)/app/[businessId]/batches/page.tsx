import { Suspense } from "react"

import { InventoryTabs } from "@/components/products/catalog-tabs"
import { ModulePage } from "@/components/shell/ModulePage"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function Page({
  params,
}: {
  params: Promise<{ businessId: string }>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Screen params={params} />
    </Suspense>
  )
}

async function Screen({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params
  return (
    <ModulePage
      section="Inventory"
      title="Batches"
      description="Lot and batch tracking for inventory."
      nav={<InventoryTabs businessKey={businessId} />}
    />
  )
}
