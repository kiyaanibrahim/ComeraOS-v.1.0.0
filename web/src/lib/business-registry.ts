export type RegistryMatch = {
  name: string
  type: string
  entity_type: "company" | null
  status: string
  registration_number: string | null
}

export type RegistrySearch =
  | { result_type: "none"; count: 0; results: [] }
  | { result_type: "single" | "multiple"; count: number; results: RegistryMatch[] }

const currentCards =
  /<span[^>]*\bclass="[^"]*\bbadge\b[^"]*"[^>]*>\s*([^<]+?)\s*<\/span>[\s\S]*?<h3[^>]*>\s*([^<]+?)\s*<\/h3>\s*<p[^>]*>\s*(?:Registration Number:\s*)?([^<]+?)\s*<\/p>\s*<p[^>]*>\s*(?:Status:\s*)?([^<]+?)\s*<\/p>/gi

const legacyCards =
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

function labeled(value: string, label: string) {
  const prefix = new RegExp(`^${label}:\\s*`, "i")
  return decode(value).replace(prefix, "").trim()
}

export function entityTypeFor(label: string): "company" | null {
  return label.trim().toLowerCase() === "company" ? "company" : null
}

function pushMatch(
  matches: RegistryMatch[],
  name: string,
  type: string,
  status: string,
  registrationNumber: string | null
) {
  if (!name || !type || !status) return
  matches.push({
    name,
    type,
    entity_type: entityTypeFor(type),
    status,
    registration_number: registrationNumber,
  })
}

export function parseRegistryHtml(html: string): RegistryMatch[] {
  const matches: RegistryMatch[] = []
  for (const found of html.matchAll(currentCards)) {
    const type = decode(found[1] ?? "")
    const name = decode(found[2] ?? "")
    const registrationNumber = labeled(found[3] ?? "", "Registration Number") || null
    const status = labeled(found[4] ?? "", "Status")
    pushMatch(matches, name, type, status, registrationNumber)
    if (matches.length === 40) return matches
  }
  if (matches.length > 0) return matches

  for (const found of html.matchAll(legacyCards)) {
    const name = decode(found[1] ?? "")
    const type = decode(found[2] ?? "")
    const status = decode(found[3] ?? "")
    pushMatch(matches, name, type, status, null)
    if (matches.length === 40) break
  }
  return matches
}

export function registrySearch(matches: RegistryMatch[]): RegistrySearch {
  const companies = matches.filter((match) => match.entity_type === "company")
  if (companies.length === 0) return { result_type: "none", count: 0, results: [] }
  return {
    result_type: companies.length === 1 ? "single" : "multiple",
    count: companies.length,
    results: companies,
  }
}
