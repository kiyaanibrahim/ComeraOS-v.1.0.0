"use client"

import { createContext, useContext, type ReactNode } from "react"
import { usePathname } from "next/navigation"

import { deskHref, deskPathname, isPreviewPath } from "@/lib/desk-path"

const PreviewModeContext = createContext(false)

export function PreviewModeProvider({ children }: { children: ReactNode }) {
  return <PreviewModeContext.Provider value={true}>{children}</PreviewModeContext.Provider>
}

export function usePreviewMode() {
  return useContext(PreviewModeContext)
}

export function useDeskPathname() {
  const pathname = usePathname() ?? ""
  const preview = usePreviewMode()
  if (!preview) return pathname
  if (isPreviewPath(pathname)) return pathname
  if (pathname === "/app" || pathname.startsWith("/app/")) return pathname.replace(/^\/app/, "/preview")
  return "/preview"
}

export function useDeskHref() {
  const pathname = useDeskPathname()
  return (href: string) => deskHref(href, pathname)
}

export function useAppPathname() {
  return deskPathname(useDeskPathname())
}
