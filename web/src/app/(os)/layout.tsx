import { Suspense } from "react"
import { connection } from "next/server"

import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { PageFrame } from "@/components/shell/page-frame"
import { ShellDataProvider } from "@/components/shell/shell-data"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ShellSkeleton } from "@/components/ui/skeleton"
import { loadOsShell } from "@/lib/shell-data"
import { redirect } from "next/navigation"

export default function OsLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AuthenticatedOs>{children}</AuthenticatedOs>
    </Suspense>
  )
}

async function AuthenticatedOs({ children }: { children: React.ReactNode }) {
  await connection()
  const shell = await loadOsShell()
  if (!shell.userId) redirect("/login")
  if (!shell.phone?.trim()) redirect("/finish-signup")

  return (
    <ShellDataProvider profile={shell.profile} businesses={shell.businesses}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-h-0 min-w-0">
          <AppHeader />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-clip overflow-y-auto px-4 pt-4 sm:px-6 sm:pt-6">
            <PageFrame>{children}</PageFrame>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </ShellDataProvider>
  )
}
