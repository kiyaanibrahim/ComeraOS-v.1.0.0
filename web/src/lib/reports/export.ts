import { reportBySlug } from "@/lib/reports/catalog"
import { toCsv, toXlsx } from "@/lib/reports/files"
import { loadReportContext } from "@/lib/reports/load"
import { toEwityPdf } from "@/lib/reports/pdf"
import { buildTemplate, generatedAt } from "@/lib/reports/templates"
import type { ReportSearch } from "@/lib/reports/range"
import { createClient } from "@/lib/supabase/server"

export type ReportFile = {
  filename: string
  mime: string
  body: Uint8Array | string
}

async function generatedBy() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return "User"
  const profile = await supabase.from("profiles_directory").select("display_name, email").eq("id", data.user.id).maybeSingle()
  return profile.data?.display_name || profile.data?.email || "User"
}

export async function buildReportFile(
  businessKey: string,
  slug: string,
  formatId: string,
  search: ReportSearch,
  kind?: string,
): Promise<ReportFile | { error: string; status: number }> {
  const report = reportBySlug.get(slug)
  if (!report) return { error: "This report is not available.", status: 404 }
  const format = report.formats.find((item) => item.id === formatId && (!kind || item.kind === kind))
  if (!format) return { error: "This download format is not available.", status: 404 }
  const context = await loadReportContext(businessKey, slug, search)
  if (!context) return { error: "This report is not available.", status: 404 }

  let built
  try {
    built = await buildTemplate(context, formatId)
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not load this report.", status: 500 }
  }

  const stamp = context.report.filter === "day" || context.report.filter === "expired-from" ? context.range.day : `${context.range.from}_${context.range.to}`
  const base = `${report.slug}-${format.id}-${stamp}`

  if (format.kind === "CSV") {
    return { filename: `${base}.csv`, mime: "text/csv; charset=utf-8", body: toCsv(built.csv) }
  }
  if (format.kind === "XLSX") {
    return {
      filename: `${base}.xlsx`,
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: toXlsx(built.csv),
    }
  }
  return {
    filename: `${base}.pdf`,
    mime: "application/pdf",
    body: toEwityPdf({
      title: built.title,
      company: context.name,
      meta: built.meta,
      landscape: built.landscape,
      sections: built.sections,
      generatedBy: await generatedBy(),
      generatedAt: generatedAt(context.timezone),
    }),
  }
}
