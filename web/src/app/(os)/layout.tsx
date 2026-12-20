import { Suspense } from "react"
import { connection } from "next/server"

import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { PageFrame } from "@/components/shell/page-frame"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ShellSkeleton } from "@/components/ui/skeleton"
import { createClient } from "@/lib/supabase/server"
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
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect("/login")

  const { data: profile } = await supabase.from("profiles").select("phone").eq("id", data.user.id).maybeSingle()
  if (!profile?.phone?.trim()) redirect("/finish-signup")

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-h-0 min-w-0">
        <AppHeader />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-clip overflow-y-auto p-4 sm:p-6">
          <PageFrame>{children}</PageFrame>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
