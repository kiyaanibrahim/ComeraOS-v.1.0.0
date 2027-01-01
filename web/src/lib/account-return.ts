const key = "comera.account-return"

function pathOnly(pathname: string) {
  return pathname.split("?")[0]?.replace(/\/$/, "") || "/"
}

function isAccountPath(pathname: string) {
  const path = pathOnly(pathname)
  return path === "/app/account" || path.startsWith("/app/account/")
}

export function rememberAccountReturn(pathname: string) {
  const path = pathOnly(pathname)
  if (isAccountPath(path) || !path.startsWith("/") || path.startsWith("//")) return
  sessionStorage.setItem(key, path)
}

export function accountReturnHref() {
  if (typeof window === "undefined") return "/app"
  const stored = sessionStorage.getItem(key)
  if (!stored || !stored.startsWith("/") || stored.startsWith("//") || isAccountPath(stored)) return "/app"
  return stored
}
