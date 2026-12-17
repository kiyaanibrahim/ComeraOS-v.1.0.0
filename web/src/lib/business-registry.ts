export type RegistryMatch = {
  name: string
  type: string
  entity_type: "company" | null
  status: string
}

export type RegistrySearch =
  | { result_type: "none"; count: 0; results: [] }
  | { result_type: "single" | "multiple"; count: number; results: RegistryMatch[] }

const blocks =
  /<h3[^>]*\btitle="([^"]*)"[\s\S]*?<p[^>]*>\s*([^<]+?)\s*<\/p>\s*<p>\s*([^<]+?)\s*<\/p>/gi

function decode(value: string) {
  return value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim()
}

export function entityTypeFor(label: string): "company" | null {
  return label.trim().toLowerCase() === "company" ? "company" : null
}

export function parseRegistryHtml(html: string): RegistryMatch[] {
  const matches: RegistryMatch[] = []
  for (const found of html.matchAll(blocks)) {
    const name = decode(found[1] ?? "")
    const type = decode(found[2] ?? "")
    const status = decode(found[3] ?? "")
    if (!name || !type || !status) continue
    matches.push({ name, type, entity_type: entityTypeFor(type), status })
    if (matches.length === 20) break
  }
  return matches
}

export function registrySearch(matches: RegistryMatch[]): RegistrySearch {
  if (matches.length === 0) return { result_type: "none", count: 0, results: [] }
  return {
    result_type: matches.length === 1 ? "single" : "multiple",
    count: matches.length,
    results: matches,
  }
}
