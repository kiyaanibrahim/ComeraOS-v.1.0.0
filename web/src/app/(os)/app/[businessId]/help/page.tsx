import { Suspense } from "react"

import { HelpPage } from "@/components/floor/help-page"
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
  return <HelpPage businessKey={businessId} />
}
