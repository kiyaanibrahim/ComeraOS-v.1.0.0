import { Suspense } from "react"

import { SuppliersDesk } from "@/components/inventory/suppliers-desk"
import { PageSkeleton } from "@/components/ui/skeleton"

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
  return <SuppliersDesk businessKey={businessId} />
}
