import { redirect } from "next/navigation"

export default async function Page({
  params,
}: {
  params: Promise<{ businessId: string; customerId: string }>
}) {
  const { businessId, customerId } = await params
  redirect(`/app/${businessId}/crm?customer=${customerId}`)
}
