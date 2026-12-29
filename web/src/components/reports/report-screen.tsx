import Link from "next/link"

import { ReportFilters } from "@/components/reports/report-filters"
import { ReportView } from "@/components/reports/report-view"
import { reportsHref } from "@/lib/reports/catalog"
import { loadReport, loadReportContext } from "@/lib/reports/load"
import type { ReportSearch } from "@/lib/reports/range"

export async function ReportScreen({
  businessKey,
  slug,
  search,
}: {
  businessKey: string
  slug: string
  search: ReportSearch
}) {
  const context = await loadReportContext(businessKey, slug, search)
  if (!context) {
    return <p className="text-sm text-muted-foreground">This report is not available.</p>
  }

  let result
  try {
    result = await loadReport(context)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load this report."
    return <p className="text-sm text-destructive">{message}</p>
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-1">
          <Link href={reportsHref(businessKey)} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            Reports
          </Link>
          <h1 className="font-heading text-xl font-medium tracking-tight">{context.report.title}</h1>
          <p className="text-sm text-muted-foreground">{context.report.description}</p>
        </div>
        <ReportFilters filter={context.report.filter} range={context.range} places={context.places} />
      </div>
      <ReportView result={result} csvName={`${context.report.slug}.csv`} />
    </div>
  )
}
