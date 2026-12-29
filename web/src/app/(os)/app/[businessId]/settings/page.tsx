import { Suspense } from "react"

import { SettingsOverview } from "@/components/settings/settings-overview"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function SettingsPage({
  params,
}: {
  params: Promise<{ businessId: string }>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview params={params} />
    </Suspense>
  )
}

async function Overview({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params
  return <SettingsOverview businessKey={businessId} />
}
