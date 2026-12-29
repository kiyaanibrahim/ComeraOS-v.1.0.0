import { Suspense } from "react"

import { OnlineOrders } from "@/components/floor/online-orders"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function Page({ params }: { params: Promise<{ businessId: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Screen params={params} />
    </Suspense>
  )
}

async function Screen({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params
  return <OnlineOrders businessKey={businessId} />
}
