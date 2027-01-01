import { Suspense } from "react"

import { CompanySetup } from "@/components/setup/company-setup"
import { PageSkeleton } from "@/components/ui/skeleton"
import { previewCompanyId } from "@/lib/preview/fixtures"

export default function PreviewSetupPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <div className="h-[calc(100dvh-3.5rem)] min-h-[960px] overflow-hidden bg-background">
        <CompanySetup companyId={previewCompanyId} embedded />
      </div>
    </Suspense>
  )
}
