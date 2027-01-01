import { redirect } from "next/navigation"

import { previewDeskRoot } from "@/lib/preview/request"

export default async function Page({
  params,
}: {
  params: Promise<{ businessId: string; customerId: string }>
}) {
  const { businessId, customerId } = await params
  const root = await previewDeskRoot()
  redirect(`${root}/${businessId}/crm?customer=${customerId}`)
}
