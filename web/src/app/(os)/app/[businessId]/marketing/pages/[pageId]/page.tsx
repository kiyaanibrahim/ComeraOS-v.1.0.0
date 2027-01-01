import { Suspense } from "react"

import { MarketingPageEditor } from "@/components/marketing/pages"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function Page({ params }: { params: Promise<{ businessId: string; pageId: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Screen params={params} />
    </Suspense>
  )
}

async function Screen({ params }: { params: Promise<{ businessId: string; pageId: string }> }) {
  const { businessId, pageId } = await params
  return <MarketingPageEditor businessKey={businessId} pageId={pageId} />
}
