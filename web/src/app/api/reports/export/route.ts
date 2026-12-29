import { NextResponse } from "next/server"

import { buildReportFile } from "@/lib/reports/export"
import type { ReportSearch } from "@/lib/reports/range"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const business = url.searchParams.get("business") ?? ""
  const slug = url.searchParams.get("slug") ?? ""
  const format = url.searchParams.get("format") ?? ""
  const search: ReportSearch = {
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    day: url.searchParams.get("day") ?? undefined,
    location: url.searchParams.get("location") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    brand: url.searchParams.get("brand") ?? undefined,
    supplier: url.searchParams.get("supplier") ?? undefined,
    customer: url.searchParams.get("customer") ?? undefined,
    user: url.searchParams.get("user") ?? undefined,
    stock: url.searchParams.get("stock") ?? undefined,
    change: url.searchParams.get("change") ?? undefined,
    deleted: url.searchParams.get("deleted") ?? undefined,
    goodsFrom: url.searchParams.get("goodsFrom") ?? undefined,
    goodsTo: url.searchParams.get("goodsTo") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
  }

  const file = await buildReportFile(business, slug, format, search, url.searchParams.get("kind") ?? undefined)
  if ("error" in file) {
    return NextResponse.json({ error: file.error }, { status: file.status })
  }

  const body = typeof file.body === "string" ? file.body : Buffer.from(file.body)
  return new NextResponse(body, {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `attachment; filename="${file.filename}"`,
    },
  })
}
