import { NextResponse } from "next/server"

import { parseRegistryHtml, registrySearch, type RegistrySearch } from "@/lib/business-registry"

export const maxDuration = 60

const windowMs = 60_000
const limit = 40
const cacheMs = 10 * 60_000
const upstreamTimeoutMs = 25_000
const hits = new Map<string, number[]>()
const cache = new Map<string, { at: number; data: RegistrySearch }>()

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

async function fetchRegistry(query: string) {
  const upstream = await fetch("https://business.egov.mv/BusinessRegistry/SearchBusinessRegistry", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: new URLSearchParams({ query }),
    signal: AbortSignal.timeout(upstreamTimeoutMs),
    cache: "no-store",
  })
  if (!upstream.ok) throw new Error("Registry lookup unavailable.")
  return registrySearch(parseRegistryHtml(await upstream.text()))
}

async function searchRegistry(query: string) {
  try {
    return await fetchRegistry(query)
  } catch {
    return await fetchRegistry(query)
  }
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? ""
  if (query.length < 3 || query.length > 80) {
    return NextResponse.json({ error: "Enter between 3 and 80 characters." }, { status: 400 })
  }

  const key = query.toLowerCase()
  const cached = cache.get(key)
  if (cached && Date.now() - cached.at < cacheMs) {
    return NextResponse.json({ data: registrySearch(cached.data.results) })
  }

  if (!allowed(clientIp(request), Date.now())) {
    return NextResponse.json({ error: "Registry lookup unavailable." }, { status: 429 })
  }

  try {
    const data = await searchRegistry(query)
    cache.set(key, { at: Date.now(), data })
    return NextResponse.json({ data })
  } catch {
    return NextResponse.json({ error: "Registry lookup unavailable." }, { status: 502 })
  }
}
