import { deskPathname, deskRoot } from "@/lib/desk-path"

export type ShellLayer =
  | "businesses"
  | "home"
  | "settings"
  | "admin"
  | "account"

export function resolveShell(pathname: string): {
  layer: ShellLayer
  businessId: string | null
} {
  const path = deskPathname(pathname).split("?")[0]?.replace(/\/$/, "") || "/"

  if (path === "/app") {
    return { layer: "businesses", businessId: null }
  }
  if (path === "/app/account" || path.startsWith("/app/account/")) {
    return { layer: "account", businessId: null }
  }
  if (path === "/app/admin" || path.startsWith("/app/admin/")) {
    return { layer: "admin", businessId: null }
  }
  if (path === "/app/setup" || path.startsWith("/app/setup/")) {
    return { layer: "businesses", businessId: null }
  }

  const match = path.match(/^\/app\/([^/]+)(\/.*)?$/)
  if (!match) {
    return { layer: "businesses", businessId: null }
  }

  const businessId = match[1] ?? null
  return { layer: "home", businessId }
}

export function withBusiness(pathname: string, fromId: string, toId: string) {
  const root = deskRoot(pathname)
  const prefix = `${root}/${fromId}`
  if (pathname === prefix) return `${root}/${toId}`
  if (pathname.startsWith(`${prefix}/`)) {
    return `${root}/${toId}${pathname.slice(prefix.length)}`
  }
  return `${root}/${toId}`
}
