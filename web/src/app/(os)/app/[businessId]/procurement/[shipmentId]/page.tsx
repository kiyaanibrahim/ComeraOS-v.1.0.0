import { Suspense } from "react"

import { ShipmentDetail } from "@/components/procurement/shipment-detail"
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
  return <ShipmentDetail businessKey={businessId} shipmentId={shipmentId} />
}
