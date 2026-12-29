function pdfEscape(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)")
}

function latin(value: string) {
  return value
    .replaceAll("–", "-")
    .replaceAll("—", "-")
    .replaceAll("’", "'")
    .replaceAll("‘", "'")
    .replaceAll("“", '"')
    .replaceAll("”", '"')
    .replace(/[^\x20-\x7E]/g, "?")
}

export type PdfColumn = {
  label: string
  width: number
  align?: "left" | "right"
}

export type PdfSection = {
  title?: string
  meta?: string[]
  columns?: PdfColumn[]
  rows: string[][]
  note?: string
}

type Page = { landscape: boolean; lines: string[] }

function pageSize(landscape: boolean) {
  return landscape ? { width: 842, height: 595 } : { width: 595, height: 842 }
}

function fit(value: string, width: number, size: number) {
  const max = Math.max(1, Math.floor(width / (size * 0.5)))
  const text = latin(value)
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1))}.`
}

function drawText(x: number, y: number, size: number, text: string, bold = false) {
  return `BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfEscape(latin(text))}) Tj ET`
}

export function toEwityPdf(input: {
  title: string
  company: string
  meta: string[]
  landscape?: boolean
  sections: PdfSection[]
  generatedBy: string
  generatedAt: string
}) {
  const landscape = Boolean(input.landscape)
  const size = pageSize(landscape)
  const left = 28
  const right = size.width - 28
  const usable = right - left
  const pages: Page[] = []
  let page: Page = { landscape, lines: [] }
  let y = size.height - 36

  function pushPage() {
    pages.push(page)
    page = { landscape, lines: [] }
    y = size.height - 36
    page.lines.push(drawText(left, y, 11, input.title, true))
    y -= 18
  }

  function ensure(space: number) {
    if (y - space < 42) pushPage()
  }

  page.lines.push(drawText(left, y, 14, input.title, true))
  y -= 16
  page.lines.push(drawText(left, y, 10, input.company, true))
  y -= 14
  page.lines.push(drawText(left, y, 11, input.title, true))
  y -= 16
  for (const line of input.meta) {
    page.lines.push(drawText(left, y, 9, line))
    y -= 12
  }
  y -= 6

  for (const section of input.sections) {
    if (section.title) {
      ensure(20)
      page.lines.push(drawText(left, y, 10, section.title, true))
      y -= 14
    }
    for (const line of section.meta ?? []) {
      ensure(14)
      page.lines.push(drawText(left, y, 9, line))
      y -= 12
    }
    const columns = section.columns ?? []
    const totalWeight = columns.reduce((sum, column) => sum + column.width, 0) || 1
    const widths = columns.map((column) => (column.width / totalWeight) * usable)

    function drawRow(values: string[], bold: boolean) {
      ensure(14)
      let x = left
      values.forEach((value, index) => {
        const width = widths[index] ?? 40
        const align = columns[index]?.align ?? "left"
        const text = fit(value, width - 4, 8)
        const textWidth = text.length * 4
        const drawX = align === "right" ? x + width - 4 - textWidth : x
        page.lines.push(drawText(drawX, y, 8, text, bold))
        x += width
      })
      y -= 12
    }

    if (columns.length > 0) drawRow(columns.map((column) => column.label), true)
    if (section.rows.length === 0) {
      ensure(14)
      page.lines.push(drawText(left, y, 8, "No rows for this filter."))
      y -= 12
    } else {
      for (const row of section.rows) drawRow(row, false)
    }
    if (section.note) {
      ensure(16)
      y -= 4
      page.lines.push(drawText(left, y, 8, section.note))
      y -= 12
    }
    y -= 8
  }

  pages.push(page)
  const total = pages.length
  pages.forEach((item, index) => {
    const footerY = 24
    item.lines.push(drawText(left, footerY + 12, 8, `Page ${index + 1} of ${total}`))
    item.lines.push(drawText(left, footerY, 8, `Generated at ${input.generatedAt} by ${input.generatedBy}`))
  })

  const objects: string[] = []
  const pageIds: number[] = []
  let nextId = 3
  const fontId = 3 + pages.length * 2
  const boldId = fontId + 1
  pages.forEach((item) => {
    const pageId = nextId
    const contentId = nextId + 1
    nextId += 2
    pageIds.push(pageId)
    const box = pageSize(item.landscape)
    const content = item.lines.join("\n")
    objects[pageId] =
      `${pageId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${box.width} ${box.height}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldId} 0 R >> >> >> endobj\n`
    objects[contentId] = `${contentId} 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n`
  })
  objects[1] = "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
  objects[2] = `2 0 obj << /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >> endobj\n`
  objects[fontId] = `${fontId} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n`
  objects[boldId] = `${boldId} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n`

  let offset = 9
  const offsets = [0]
  let body = "%PDF-1.4\n"
  for (let id = 1; id <= boldId; id += 1) {
    offsets.push(offset)
    body += objects[id]
    offset += objects[id].length
  }
  const xref = [
    "xref",
    `0 ${boldId + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((value) => `${String(value).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${boldId + 1} /Root 1 0 R >>`,
    "startxref",
    String(offset),
    "%%EOF",
  ].join("\n")
  return new TextEncoder().encode(`${body}${xref}`)
}
