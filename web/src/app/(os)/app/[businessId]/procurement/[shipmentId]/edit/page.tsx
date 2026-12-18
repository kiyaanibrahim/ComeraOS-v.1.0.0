import { Suspense } from "react"

import { ShipmentComposer } from "@/components/procurement/shipment-composer"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function Page({
  params,
}: {
  params: Promise<{ businessId: string; shipmentId: string }>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Desk params={params} />
    </Suspense>
  )
}

async function Desk({
  params,
}: {
  params: Promise<{ businessId: string; shipmentId: string }>
}) {
  const { businessId, shipmentId } = await params
  return <ShipmentComposer businessKey={businessId} shipmentId={shipmentId} />
}
