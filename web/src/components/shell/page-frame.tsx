"use client"

import { useDeskPathname } from "@/components/preview/preview-mode"
import { cn } from "cn"

export function PageFrame({ children }: { children: React.ReactNode }) {
  const pathname = useDeskPathname()
  const full = /\/pos$/.test(pathname) || /\/setup(?:\/|$)/.test(pathname) || /\/marketing\/editor$/.test(pathname)

  return (
    <div className={cn("mx-auto flex w-full min-h-full min-w-0 flex-1 flex-col", !full && "max-w-6xl pb-8 sm:pb-10")}>
      {children}
    </div>
  )
}
