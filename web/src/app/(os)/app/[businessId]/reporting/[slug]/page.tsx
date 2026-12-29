import { redirect } from "next/navigation"

import { reportBySlug, reportsHref } from "@/lib/reports/catalog"

export default async function Page({
  params,
}: {
  params: Promise<{ businessId: string; slug: string }>
}) {
  const { businessId, slug } = await params
  if (!reportBySlug.has(slug)) redirect(reportsHref(businessId))
  redirect(`${reportsHref(businessId)}?report=${encodeURIComponent(slug)}`)
}
