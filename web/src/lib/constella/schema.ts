import type { SchemaField, SectionSchema, ThemeFiles } from "@/lib/constella/types"

const SCHEMA_BLOCK = /\{%\s*schema\s*%\}([\s\S]*?)\{%\s*endschema\s*%\}/i

export function extractSchema(source: string): SectionSchema | null {
  const match = source.match(SCHEMA_BLOCK)
  if (!match?.[1]) return null
  try {
    const parsed = JSON.parse(match[1]) as SectionSchema
    return {
      name: parsed.name || "Section",
      settings: Array.isArray(parsed.settings) ? parsed.settings : [],
      blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [],
      max_blocks: parsed.max_blocks,
    }
  } catch {
    return null
  }
}

export function stripSchema(source: string) {
  return source.replace(SCHEMA_BLOCK, "")
}

export function sectionSchemas(files: ThemeFiles) {
  const schemas: Record<string, SectionSchema> = {}
  for (const [path, source] of Object.entries(files)) {
    const match = path.match(/^sections\/([^/]+)\.(constella|liquid)$/)
    if (!match?.[1]) continue
    const schema = extractSchema(source)
    if (schema) schemas[match[1]] = schema
  }
  return schemas
}

export function defaultSettings(fields: SchemaField[]) {
  const settings: Record<string, unknown> = {}
  for (const field of fields) {
    if (field.default !== undefined) settings[field.id] = field.default
  }
  return settings
}
