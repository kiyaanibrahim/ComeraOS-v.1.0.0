import { Suspense } from "react"

import { ModulePage } from "@/components/shell/ModulePage"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Screen />
    </Suspense>
  )
}

async function Screen() {
  return (
    <ModulePage
      section="Products"
      title="Categories"
      description="Taxonomy for products and catalogue browsing."
    />
  )
}
