export function storefrontRedirect(request: Request, path: string) {
  const url = new URL(request.url)
  const host = request.headers.get("host")
  if (host) url.host = host
  if (url.hostname === "0.0.0.0") url.hostname = "localhost"
  url.pathname = path
  url.search = ""
  return url
}
