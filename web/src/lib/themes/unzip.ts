const MAX_FILES = 250
const MAX_BYTES = 2_000_000

function u16(view: DataView, offset: number) {
  return view.getUint16(offset, true)
}

function u32(view: DataView, offset: number) {
  return view.getUint32(offset, true)
}

async function inflate(data: Uint8Array) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser cannot unpack a theme zip.")
  }
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function decodeName(bytes: Uint8Array) {
  return new TextDecoder().decode(bytes).replace(/\\/g, "/")
}

function keepPath(path: string) {
  const clean = path.replace(/^\/+/, "")
  if (!clean || clean.endsWith("/")) return false
  if (clean.includes("..")) return false
  return /^(layout|templates|sections|snippets|assets|config|locales)\//.test(clean)
}

export async function unzipTheme(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const files: Record<string, string> = {}
  let offset = 0
  let total = 0

  while (offset + 30 <= bytes.length) {
    const signature = u32(view, offset)
    if (signature !== 0x04034b50) break
    const method = u16(view, offset + 8)
    const compressed = u32(view, offset + 18)
    const uncompressed = u32(view, offset + 22)
    const nameLen = u16(view, offset + 26)
    const extraLen = u16(view, offset + 28)
    const nameStart = offset + 30
    const dataStart = nameStart + nameLen + extraLen
    const name = decodeName(bytes.subarray(nameStart, nameStart + nameLen))
    const payload = bytes.subarray(dataStart, dataStart + compressed)
    offset = dataStart + compressed

    if (!keepPath(name)) continue
    if (Object.keys(files).length >= MAX_FILES) throw new Error("That theme has too many files.")
    const raw = method === 0 ? payload : method === 8 ? await inflate(payload) : null
    if (!raw) throw new Error("That zip uses a compression method this desk cannot read.")
    total += raw.byteLength || uncompressed
    if (total > MAX_BYTES) throw new Error("That theme is larger than 2 MB.")
    files[name] = new TextDecoder().decode(raw)
  }

  return files
}

export async function readThemeUpload(file: File) {
  if (file.name.toLowerCase().endsWith(".zip")) {
    return unzipTheme(await file.arrayBuffer())
  }
  throw new Error("Upload a theme zip that contains layout, templates, and sections.")
}

export function themeNameFromFiles(files: Record<string, string>, fallback: string) {
  const schema = files["config/settings_schema.json"]
  if (schema) {
    try {
      const parsed = JSON.parse(schema) as { name?: string; theme_name?: string }[]
      const named = parsed.find((item) => item.theme_name || item.name)
      if (named?.theme_name) return named.theme_name
    } catch {
      // Keep the fallback name when the schema is not JSON.
    }
  }
  return fallback.replace(/\.zip$/i, "") || "Imported theme"
}

export function assertThemeFiles(files: Record<string, string>) {
  const hasLayout = Boolean(files["layout/theme.liquid"] || files["layout/theme.constella"])
  if (!hasLayout) throw new Error("The theme needs layout/theme.liquid or layout/theme.constella.")
  return files
}
