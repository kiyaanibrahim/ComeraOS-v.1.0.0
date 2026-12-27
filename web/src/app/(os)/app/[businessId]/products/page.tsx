import { Suspense } from "react"

import { ProductDesk } from "@/components/products/product-desk"
import { PageSkeleton } from "@/components/ui/skeleton"
import { loadProductCatalog } from "@/lib/desk-load"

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
  const initial = await loadProductCatalog(businessId)
  return <ProductDesk businessKey={businessId} initial={initial} />
}
