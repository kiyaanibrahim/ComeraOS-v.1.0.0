import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

function copySession(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie)
  })
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = from.headers.get(header)
    if (value) to.headers.set(header, value)
  }
}

function requestHeaders(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.delete("x-comera-preview")
  const pathname = request.nextUrl.pathname
  if (pathname === "/preview" || pathname.startsWith("/preview/")) {
    headers.set("x-comera-preview", "1")
  }
  return headers
}

export async function proxy(request: NextRequest) {
  const headers = requestHeaders(request)
  let response = NextResponse.next({ request: { headers } })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return response

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, cookieHeaders) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request: { headers } })
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })
        Object.entries(cookieHeaders).forEach(([name, value]) => {
          response.headers.set(name, value)
        })
      },
    },
  })

  const { data } = await supabase.auth.getClaims()
  const pathname = request.nextUrl.pathname
  if (!data?.claims && pathname.startsWith("/app")) {
    const login = request.nextUrl.clone()
    login.pathname = "/login"
    login.search = ""
    const redirect = NextResponse.redirect(login)
    copySession(response, redirect)
    return redirect
  }

  if (data?.claims && (pathname.startsWith("/app") || pathname === "/finish-signup")) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      const challenge = request.nextUrl.clone()
      challenge.pathname = "/login/mfa"
      challenge.search = ""
      challenge.searchParams.set("next", `${pathname}${request.nextUrl.search}`)
      const redirect = NextResponse.redirect(challenge)
      copySession(response, redirect)
      return redirect
    }
  }

  return response
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
