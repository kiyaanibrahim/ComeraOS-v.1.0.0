import { Suspense } from "react"

import { CatalogTabs } from "@/components/products/catalog-tabs"
import { ModulePage } from "@/components/shell/ModulePage"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function Page({
  params,
}: {
  params: Promise<{ businessId: string }>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Screen params={params} />
    </Suspense>
  )
}

async function Screen({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params
  return (
    <ModulePage
      section="Products"
      title="Categories"
      description="Taxonomy for products and catalogue browsing."
      nav={<CatalogTabs businessKey={businessId} />}
    />
  )
}
