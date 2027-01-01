"use client"

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"

import { deskHref } from "@/lib/desk-path"

function rewriteAppUrl(url: string) {
  if (url === "/app" || url.startsWith("/app?") || url.startsWith("/app/") || url.startsWith("/app#")) {
    const hashIndex = url.indexOf("#")
    const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url
    const hash = hashIndex >= 0 ? url.slice(hashIndex) : ""
    const [path, query] = withoutHash.split("?")
    const next = deskHref(path || "/app", "/preview")
    return `${next}${query ? `?${query}` : ""}${hash}`
  }
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.origin !== window.location.origin) return url
    if (parsed.pathname === "/app" || parsed.pathname.startsWith("/app/")) {
      parsed.pathname = deskHref(parsed.pathname, "/preview")
      return `${parsed.pathname}${parsed.search}${parsed.hash}`
    }
  } catch {
    return url
  }
  return url
}

export function PreviewKeep() {
  const router = useRouter()
  usePathname()

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target
      if (!(target instanceof Element)) return
      const anchor = target.closest("a")
      if (!anchor) return
      const href = anchor.getAttribute("href")
      if (!href) return
      const next = rewriteAppUrl(href)
      if (next === href) return
      event.preventDefault()
      event.stopPropagation()
      router.push(next)
    }

    document.addEventListener("click", onClick, true)
    const push = history.pushState.bind(history)
    const replace = history.replaceState.bind(history)
    history.pushState = (data, unused, url) => {
      push(data, unused, typeof url === "string" ? rewriteAppUrl(url) : url)
    }
    history.replaceState = (data, unused, url) => {
      replace(data, unused, typeof url === "string" ? rewriteAppUrl(url) : url)
    }

    return () => {
      document.removeEventListener("click", onClick, true)
      history.pushState = push
      history.replaceState = replace
    }
  }, [router])

  return null
}
