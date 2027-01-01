import { Suspense } from "react"
import { notFound } from "next/navigation"

import { ShellDataProvider } from "@/components/shell/shell-data"
import { PageSkeleton } from "@/components/ui/skeleton"
import { previewBusiness, previewRecord, previewShell, previewSlug } from "@/lib/preview/fixtures"

export default function PreviewBusinessLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ businessId: string }>
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PreviewBusinessShell params={params}>{children}</PreviewBusinessShell>
    </Suspense>
  )
}

async function PreviewBusinessShell({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ businessId: string }>
}) {
  const { businessId } = await params
  if (businessId !== previewSlug && businessId !== previewRecord.id) notFound()
  return (
    <ShellDataProvider profile={null} businesses={[previewBusiness]} business={previewShell}>
      {children}
    </ShellDataProvider>
  )
}
