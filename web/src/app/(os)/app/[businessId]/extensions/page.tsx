"use client"

import { useParams } from "next/navigation"

import { ExtensionsPage } from "@/components/floor/modules-page"

export default function Page() {
  const params = useParams<{ businessId: string }>()
  const businessId = params.businessId
  if (!businessId) return null
  return <ExtensionsPage businessKey={businessId} />
}
