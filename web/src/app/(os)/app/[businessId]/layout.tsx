import { Suspense } from "react"
import { notFound } from "next/navigation"
import { connection } from "next/server"

import { ShellDataProvider } from "@/components/shell/shell-data"
import { PageSkeleton } from "@/components/ui/skeleton"
import { loadBusinessShell } from "@/lib/shell-data"

export default function BusinessLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ businessId: string }>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BusinessShell params={params}>{children}</BusinessShell>
    </Suspense>
  )
}

async function BusinessShell({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ businessId: string }>
}) {
  const { businessId } = await params
  await connection()
  const business = await loadBusinessShell(businessId)
  if (!business) notFound()
  return (
    <ShellDataProvider profile={null} businesses={[]} business={business}>
      {children}
    </ShellDataProvider>
  )
}
