import { Liquid } from "liquidjs"

import { stripUnsafeMarkup, themeFile } from "@/lib/constella/files"
import { defaultSettings, extractSchema, stripSchema } from "@/lib/constella/schema"
import type { JsonTemplate, ThemeFiles } from "@/lib/constella/types"

type EngineScope = {
  files: ThemeFiles
  settingsData: Record<string, unknown>
}

function fileText(files: ThemeFiles, path: string) {
  return themeFile(files, path)
}

function sectionSource(files: ThemeFiles, type: string) {
  return stripUnsafeMarkup(stripSchema(fileText(files, `sections/${type}.constella`)))
}

function snippetSource(files: ThemeFiles, name: string) {
  return stripUnsafeMarkup(stripSchema(fileText(files, `snippets/${name}.liquid`)))
}

function parseRenderArgs(args: string) {
  const cleaned = args.trim()
  const nameMatch = cleaned.match(/^['"]([^'"]+)['"]/)
  const name = nameMatch?.[1] ?? cleaned.split(",")[0]?.replace(/['"]/g, "").trim() ?? ""
  const locals: Record<string, string> = {}
  for (const part of cleaned.split(",").slice(1)) {
    const [key, value] = part.split(":").map((item) => item.trim())
    if (!key || value === undefined) continue
    locals[key] = value.replace(/^['"]|['"]$/g, "")
  }
  return { name, locals }
}

export function createConstellaEngine(scope: EngineScope) {
  const templates: Record<string, string> = {}
  for (const [path, source] of Object.entries(scope.files)) {
    templates[path] = stripUnsafeMarkup(path.endsWith(".constella") || path.endsWith(".liquid") ? stripSchema(source) : source)
  }

  const engine = new Liquid({
    templates,
    cache: false,
    ownPropertyOnly: true,
    strictFilters: false,
    jsTruthy: false,
    outputEscape: "escape",
    relativeReference: false,
  })

  engine.registerFilter("money", (value: unknown, currency?: unknown) => {
    const amount = Number(value ?? 0)
    const code = typeof currency === "string" && currency ? currency : "MVR"
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(amount)
    } catch {
      return amount.toFixed(2)
    }
  })

  engine.registerFilter("money_with_currency", (value: unknown, currency?: unknown) => {
    const amount = Number(value ?? 0)
    const code = typeof currency === "string" && currency ? currency : "MVR"
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(amount)
    } catch {
      return amount.toFixed(2)
    }
  })

  engine.registerFilter("handle", (value: unknown) =>
    String(value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, ""),
  )

  engine.registerFilter("asset_url", (value: unknown) => String(value ?? ""))
  engine.registerFilter("image_url", (value: unknown) => {
    if (typeof value === "string") return value
    if (value && typeof value === "object" && "src" in value) return String((value as { src?: unknown }).src ?? "")
    return ""
  })
  engine.registerFilter("img_url", (value: unknown) => {
    if (typeof value === "string") return value
    if (value && typeof value === "object" && "src" in value) return String((value as { src?: unknown }).src ?? "")
    return ""
  })
  engine.registerFilter("stylesheet_tag", (value: unknown) => `<link rel="stylesheet" href="${String(value ?? "")}">`)
  engine.registerFilter("script_tag", () => "")
  engine.registerFilter("t", (value: unknown) => String(value ?? ""))

  engine.registerTag("schema", {
    parse(_token, remainTokens) {
      const stream = this.liquid.parser.parseStream(remainTokens)
      stream
        .on("tag:endschema", () => stream.stop())
        .on("template", () => undefined)
        .start()
    },
    render() {
      return ""
    },
  })

  for (const tag of ["stylesheet", "javascript", "style"] as const) {
    engine.registerTag(tag, {
      parse(_token, remainTokens) {
        const stream = this.liquid.parser.parseStream(remainTokens)
        stream
          .on(`tag:end${tag}`, () => stream.stop())
          .on("template", () => undefined)
          .start()
      },
      render() {
        return ""
      },
    })
  }

  engine.registerTag("section", {
    parse(token) {
      this.sectionName = token.args.replace(/['"]/g, "").trim()
    },
    async render(ctx) {
      const name = String(this.sectionName ?? "")
      const current = (scope.settingsData.current ?? scope.settingsData) as Record<string, unknown>
      const grouped = (current.sections ?? {}) as Record<string, { type?: string; settings?: Record<string, unknown> }>
      const installed = grouped[name]
      const type = installed?.type || name
      const schema = extractSchema(fileText(scope.files, `sections/${type}.constella`))
      const settings = { ...defaultSettings(schema?.settings ?? []), ...(installed?.settings ?? {}) }
      const html = await engine.parseAndRender(sectionSource(scope.files, type), {
        ...ctx.getAll(),
        section: { id: name, type, settings, blocks: [] },
      })
      return html
    },
  })

  engine.registerTag("render", {
    parse(token) {
      this.renderArgs = token.args
    },
    async render(ctx) {
      const { name, locals } = parseRenderArgs(String(this.renderArgs ?? ""))
      if (!name) return ""
      return engine.parseAndRender(snippetSource(scope.files, name), {
        ...ctx.getAll(),
        ...locals,
      })
    },
  })

  engine.registerTag("include", {
    parse(token) {
      this.renderArgs = token.args
    },
    async render(ctx) {
      const { name, locals } = parseRenderArgs(String(this.renderArgs ?? ""))
      if (!name) return ""
      return engine.parseAndRender(snippetSource(scope.files, name), {
        ...ctx.getAll(),
        ...locals,
      })
    },
  })

  engine.registerTag("form", {
    parse(token, remainTokens) {
      this.formType = token.args.replace(/['"]/g, "").trim()
      this.templates = []
      const stream = this.liquid.parser.parseStream(remainTokens)
      stream
        .on("tag:endform", () => stream.stop())
        .on("template", (tpl: unknown) => this.templates.push(tpl))
        .start()
    },
    *render(ctx, emitter) {
      const routes = (ctx.get(["routes"]) ?? {}) as Record<string, string>
      const type = String(this.formType ?? "")
      const action =
        type === "cart" || type === "product"
          ? routes.cart_add || routes.cart
          : type === "checkout"
            ? routes.checkout
            : routes.root
      emitter.write(`<form method="post" action="${action}">`)
      yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter)
      emitter.write("</form>")
    },
  })

  return engine
}

export async function renderConstella(files: ThemeFiles, source: string, context: Record<string, unknown>, settingsData: Record<string, unknown>) {
  const engine = createConstellaEngine({ files, settingsData })
  return engine.parseAndRender(stripUnsafeMarkup(stripSchema(source)), context)
}

export async function renderJsonTemplate(
  files: ThemeFiles,
  template: JsonTemplate,
  context: Record<string, unknown>,
  settingsData: Record<string, unknown>,
) {
  const engine = createConstellaEngine({ files, settingsData })
  const chunks: string[] = []
  for (const id of template.order ?? []) {
    const section = template.sections?.[id]
    if (!section || section.disabled) continue
    const schema = extractSchema(fileText(files, `sections/${section.type}.constella`))
    const settings = { ...defaultSettings(schema?.settings ?? []), ...(section.settings ?? {}) }
    const blocks = (section.block_order ?? Object.keys(section.blocks ?? {})).map((blockId) => {
      const block = section.blocks?.[blockId]
      return { id: blockId, type: block?.type ?? "", settings: block?.settings ?? {} }
    })
    const html = await engine.parseAndRender(sectionSource(files, section.type), {
      ...context,
      section: { id, type: section.type, settings, blocks },
    })
    chunks.push(`<div data-section-id="${id}" data-section-type="${section.type}">${html}</div>`)
  }
  return chunks.join("\n")
}
