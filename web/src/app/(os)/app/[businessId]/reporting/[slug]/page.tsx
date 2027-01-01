import { redirect } from "next/navigation"

import { previewDeskRoot } from "@/lib/preview/request"
import { reportBySlug } from "@/lib/reports/catalog"

export default async function Page({
  params,
}: {
  params: Promise<{ businessId: string; slug: string }>
}) {
  const { businessId, slug } = await params
  const root = await previewDeskRoot()
  const href = `${root}/${businessId}/reporting`
  if (!reportBySlug.has(slug)) redirect(href)
  redirect(`${href}?report=${encodeURIComponent(slug)}`)
}
