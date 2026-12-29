import { Suspense } from "react"

import { BusinessConfig } from "@/components/settings/business-config"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function Page({
  params,
}: {
  params: Promise<{ businessId: string }>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Config params={params} />
    </Suspense>
  )
}

async function Config({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params
  return <BusinessConfig businessKey={businessId} />
}
