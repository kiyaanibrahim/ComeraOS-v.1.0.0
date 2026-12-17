import { NextResponse } from "next/server"

import { parseRegistryHtml, registrySearch } from "@/lib/business-registry"

const windowMs = 60_000
const limit = 10
const hits = new Map<string, number[]>()

function allowed(ip: string, now: number) {
  const recent = (hits.get(ip) ?? []).filter((at) => now - at < windowMs)
  if (recent.length >= limit) {
    hits.set(ip, recent)
    return false
  }
  recent.push(now)
  hits.set(ip, recent)
  return true
}

function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")
  return forwarded?.split(",")[0]?.trim() || "local"
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? ""
  if (query.length < 3 || query.length > 80) {
    return NextResponse.json({ error: "Enter between 3 and 80 characters." }, { status: 400 })
  }
  if (!allowed(clientIp(request), Date.now())) {
    return NextResponse.json({ error: "Registry lookup unavailable." }, { status: 429 })
  }

  try {
    const upstream = await fetch("https://business.egov.mv/BusinessRegistry/SearchBusinessRegistry", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: new URLSearchParams({ query }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    })
    if (!upstream.ok) {
      return NextResponse.json({ error: "Registry lookup unavailable." }, { status: 502 })
    }
    const data = registrySearch(parseRegistryHtml(await upstream.text()))
    return NextResponse.json({ data })
  } catch {
    return NextResponse.json({ error: "Registry lookup unavailable." }, { status: 502 })
  }
}
