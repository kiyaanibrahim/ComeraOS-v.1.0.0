export function isPreviewPath(pathname: string) {
  return pathname === "/preview" || pathname.startsWith("/preview/")
}

export function deskPathname(pathname: string) {
  if (!isPreviewPath(pathname)) return pathname
  if (pathname === "/preview" || pathname === "/preview/") return "/app"
  return `/app/${pathname.slice("/preview/".length)}`
}

export function deskHref(href: string, pathname: string) {
  if (!isPreviewPath(pathname)) return href
  if (href === "/app") return "/preview"
  if (href.startsWith("/app/")) return `/preview/${href.slice("/app/".length)}`
  return href
}

export function deskRoot(pathname: string) {
  return isPreviewPath(pathname) ? "/preview" : "/app"
}
