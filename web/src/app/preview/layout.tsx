import type { Metadata } from "next"
import { Suspense } from "react"

import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { PreviewInset } from "@/components/preview/preview-inset"
import { PreviewKeep } from "@/components/preview/preview-keep"
import { PreviewModeProvider } from "@/components/preview/preview-mode"
import { PageFrame } from "@/components/shell/page-frame"
import { ShellDataProvider } from "@/components/shell/shell-data"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ShellSkeleton } from "@/components/ui/skeleton"
import { previewBusiness, previewProfile } from "@/lib/preview/fixtures"

export const metadata: Metadata = {
  title: "ComeraOS preview",
  robots: { index: false, follow: false },
}

export default function PreviewLayout({ children }: { children: React.ReactNode }) {
  return (
    <PreviewModeProvider>
      <ShellDataProvider profile={previewProfile} businesses={[previewBusiness]}>
        <Suspense fallback={<ShellSkeleton />}>
          <PreviewKeep />
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="min-h-0 min-w-0">
              <AppHeader />
              <PreviewInset>
                <PageFrame>{children}</PageFrame>
              </PreviewInset>
            </SidebarInset>
          </SidebarProvider>
        </Suspense>
      </ShellDataProvider>
    </PreviewModeProvider>
  )
}
