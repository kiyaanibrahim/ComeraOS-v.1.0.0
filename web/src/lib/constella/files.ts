import type { JsonTemplate, ThemeFiles } from "@/lib/constella/types"

export function normalizeThemeFiles(input: Record<string, unknown> | null | undefined): ThemeFiles {
  const files: ThemeFiles = {}
  for (const [path, value] of Object.entries(input ?? {})) {
    files[path] = typeof value === "string" ? value : JSON.stringify(value, null, 2)
  }
  return files
}

export function readJsonFile<T>(files: ThemeFiles, path: string, fallback: T): T {
  const raw = files[path]
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function themeFile(files: ThemeFiles, path: string) {
  if (files[path]) return files[path]
  const base = path.replace(/\.(constella|liquid|json)$/i, "")
  return files[`${base}.constella`] ?? files[`${base}.liquid`] ?? files[`${base}.json`] ?? files[base] ?? ""
}

export function themeLayoutSource(files: ThemeFiles) {
  const source = themeFile(files, "layout/theme.constella") || "{{ content_for_layout | raw }}"
  return source.replace(/\{\{\s*content_for_layout\s*\}\}/g, "{{ content_for_layout | raw }}")
}

export function themeCss(files: ThemeFiles) {
  return Object.entries(files)
    .filter(([path]) => path.startsWith("assets/") && path.endsWith(".css"))
    .map(([, source]) => source)
    .join("\n")
}

export function templateAliases(name: string) {
  if (name === "catalog") return ["catalog", "collection"]
  if (name === "collection") return ["collection", "catalog"]
  return [name]
}

export function readTemplate(files: ThemeFiles, name: string): JsonTemplate {
  for (const alias of templateAliases(name)) {
    const raw = themeFile(files, `templates/${alias}.json`)
    if (!raw) continue
    try {
      return JSON.parse(raw) as JsonTemplate
    } catch {
      return { sections: {}, order: [] }
    }
  }
  return { sections: {}, order: [] }
}

export function readLiquidTemplate(files: ThemeFiles, name: string) {
  for (const alias of templateAliases(name)) {
    const source = files[`templates/${alias}.liquid`] ?? files[`templates/${alias}.constella`]
    if (source) return source
  }
  return ""
}

export function stripUnsafeMarkup(source: string) {
  return source
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
}

export function handleFrom(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}
