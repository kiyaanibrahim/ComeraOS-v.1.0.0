import { Suspense } from "react"

import { RecordLedger } from "@/components/records/record-ledger"
import { TableSkeleton } from "@/components/ui/skeleton"

type ModulePageProps = {
  title: string
  description: string
  section?: string
  nav?: React.ReactNode
  children?: React.ReactNode
}

export function ModulePage({ title, description, nav, children }: ModulePageProps) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-xl font-medium tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        {nav}
      </div>
      <Suspense fallback={<TableSkeleton />}>
        {children ?? <RecordLedger title={title} />}
      </Suspense>
    </div>
  )
}
