import { Suspense } from "react"

import { MarketingEditor } from "@/components/marketing/editor"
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
  return <MarketingEditor businessKey={businessId} />
}
