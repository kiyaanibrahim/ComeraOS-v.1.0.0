import { Suspense } from "react"

import { BusinessPortfolio } from "@/components/business-portfolio"
import { DashboardSkeleton } from "@/components/ui/skeleton"

export default function BusinessesPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <BusinessesContent />
    </Suspense>
  )
}

async function BusinessesContent() {
  return <BusinessPortfolio />
}
