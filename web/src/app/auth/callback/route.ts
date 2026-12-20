import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

import { landingPath } from "@/lib/auth/landing"

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")
  const nextParam = searchParams.get("next") ?? "/app"
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/app"
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (code && url && key) {
    const jar: { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] }[] = []
    let cacheHeaders: Record<string, string> = {}
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value, options }) => {
            jar.push({ name, value, options })
          })
          cacheHeaders = headers
        },
      },
    })
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      const destination = next === "/app" ? await landingPath(supabase) : next
      const success = NextResponse.redirect(`${origin}${destination}`)
      jar.forEach(({ name, value, options }) => success.cookies.set(name, value, options))
      Object.entries(cacheHeaders).forEach(([name, value]) => {
        success.headers.set(name, value)
      })
      return success
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth`)
}
