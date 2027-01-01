"use client"

import { useDeskPathname } from "@/components/preview/preview-mode"
import { deskPathname } from "@/lib/desk-path"
import { cn } from "@/lib/utils"

export function PreviewInset({ children }: { children: React.ReactNode }) {
  const pathname = useDeskPathname()
  const path = deskPathname(pathname).split("?")[0]?.replace(/\/$/, "") || "/"
  const setup = path === "/app/setup" || path.startsWith("/app/setup/")

  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col overflow-x-clip",
        setup ? "overflow-hidden" : "overflow-y-auto px-4 pt-4 sm:px-6 sm:pt-6",
      )}
    >
      {children}
    </div>
  )
}
