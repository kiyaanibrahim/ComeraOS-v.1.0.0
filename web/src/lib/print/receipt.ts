import { quantity } from "@/lib/flow/format"
import type { Json } from "@/lib/supabase/database.types"

export const thermalPrinterName = "Comera OS Thermal Printer"

const slipWidth = 42

export type TemplateKind = "thermal" | "a4" | "a5"

export type ThermalOptions = {
  showAddress: boolean
  showCashier: boolean
  showRegister: boolean
  showCustomer: boolean
  showDate: boolean
  showBillNumber: boolean
  showCode: boolean
  showQuantity: boolean
  showUnitPrice: boolean
  showLineTotal: boolean
  showSubtotal: boolean
  showDiscount: boolean
  showTax: boolean
  showPayment: boolean
  showTendered: boolean
  printAfterSale: boolean
  footer: string
}

export type ReceiptLine = {
  name: string
  code: string
  quantity: number
  unitPrice: number
  amount: number
}

export type ReceiptTender = {
  method: string
  amount: number
  tendered?: number | null
}

export type ReceiptDocument = {
  businessName: string
  address: string
  cashier: string
  register: string
  customer: string
  customerPhone?: string
  customerAddress?: string
  billNumber: string
  soldAt: string
  currency: string
  lines: ReceiptLine[]
  subtotal: number
  discount: number
  tax: number
  taxRate?: number
  total: number
  payment: string
  tendered: number | null
  change: number | null
  tenders?: ReceiptTender[]
  options: ThermalOptions
}

export const defaultThermalOptions: ThermalOptions = {
  showAddress: true,
  showCashier: true,
  showRegister: true,
  showCustomer: true,
  showDate: true,
  showBillNumber: true,
  showCode: false,
  showQuantity: true,
  showUnitPrice: true,
  showLineTotal: true,
  showSubtotal: true,
  showDiscount: true,
  showTax: true,
  showPayment: true,
  showTendered: true,
  printAfterSale: false,
  footer: "Thank you",
}

const optionFlags = [
  "showAddress",
  "showCashier",
  "showRegister",
  "showCustomer",
  "showDate",
  "showBillNumber",
  "showCode",
  "showQuantity",
  "showUnitPrice",
  "showLineTotal",
  "showSubtotal",
  "showDiscount",
  "showTax",
  "showPayment",
  "showTendered",
  "printAfterSale",
] as const

export function parseThermalOptions(value: Json | null | undefined): ThermalOptions {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {}
  const next: ThermalOptions = { ...defaultThermalOptions }
  for (const key of optionFlags) {
    const raw = source[key]
    if (typeof raw === "boolean") next[key] = raw
  }
  if (typeof source.footer === "string") next.footer = source.footer.slice(0, 160)
  return next
}

export function addressLine(address: Json | null | undefined): string {
  if (!address || typeof address !== "object" || Array.isArray(address)) return ""
  const line = address.line
  return typeof line === "string" ? line.trim() : ""
}

function slipText(value: string) {
  return value
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replaceAll("’", "'")
    .replaceAll("“", "\"")
    .replaceAll("”", "\"")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
}

function wrapSlip(value: string) {
  const rows: string[] = []
  let current = ""
  for (const word of slipText(value).split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word
    if (next.length <= slipWidth) current = next
    else {
      if (current) rows.push(current)
      current = word.slice(0, slipWidth)
    }
  }
  if (current) rows.push(current)
  return rows.length > 0 ? rows : [""]
}

function slipPair(left: string, right: string) {
  const start = slipText(left)
  const end = slipText(right)
  const gap = slipWidth - start.length - end.length
  if (gap >= 1) return `${start}${" ".repeat(gap)}${end}`
  return `${start}\n${end.padStart(Math.min(end.length, slipWidth))}`
}

function slipCenter(value: string) {
  const text = slipText(value).slice(0, slipWidth)
  if (!text) return ""
  const pad = Math.max(0, Math.floor((slipWidth - text.length) / 2))
  return `${" ".repeat(pad)}${text}`
}

function slipFigure(value: number) {
  return value.toFixed(2)
}

function slipColumns(item: string, tails: string[]) {
  const tailWidth = 9
  const itemWidth = Math.max(8, slipWidth - tails.length * tailWidth)
  const name = slipText(item)
  const tail = tails.map((part) => slipText(part).slice(0, tailWidth).padStart(tailWidth)).join("")
  if (name.length <= itemWidth) return `${name.padEnd(itemWidth)}${tail}`
  return `${name}\n${"".padEnd(itemWidth)}${tail}`
}

export function receiptStamp(soldAt: string) {
  const sold = new Date(soldAt)
  if (Number.isNaN(sold.getTime())) return { date: "", time: "" }
  const day = String(sold.getDate()).padStart(2, "0")
  const month = String(sold.getMonth() + 1).padStart(2, "0")
  const year = String(sold.getFullYear()).slice(-2)
  const time = sold.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })
  return { date: `${day}-${month}-${year}`, time }
}

export function receiptPlainText(receipt: ReceiptDocument) {
  const options = receipt.options
  const stamp = receiptStamp(receipt.soldAt)
  const rows: string[] = [slipCenter(receipt.businessName), slipCenter("Sales Receipt")]
  if (options.showAddress && receipt.address) rows.push(...wrapSlip(receipt.address).map(slipCenter))
  rows.push("-".repeat(slipWidth), "")
  if (options.showRegister || options.showDate) {
    rows.push(slipPair(options.showRegister && receipt.register ? `Register: ${receipt.register}` : "", options.showDate ? `Date: ${stamp.date}` : ""))
  }
  if (options.showCashier || options.showDate) {
    rows.push(slipPair(options.showCashier && receipt.cashier ? `Cashier: ${receipt.cashier}` : "", options.showDate ? `Time: ${stamp.time}` : ""))
  }
  if (options.showCustomer) {
    if (options.showRegister || options.showCashier) rows.push("")
    rows.push("Customer")
    if (receipt.customer) rows.push(`Name: ${slipText(receipt.customer)}`)
    if (receipt.customerPhone) rows.push(`Mobile: ${slipText(receipt.customerPhone)}`)
    if (receipt.customerAddress) rows.push(...wrapSlip(`Address: ${receipt.customerAddress}`))
  }
  rows.push("", "Type: sale")
  if (options.showBillNumber && receipt.billNumber) rows.push(`Invoice: ${slipText(receipt.billNumber)}`)
  rows.push("-".repeat(slipWidth))
  const headers = ["Item"]
  const headerTails: string[] = []
  if (options.showQuantity) headerTails.push("Qty")
  if (options.showUnitPrice) headerTails.push("Price")
  if (options.showLineTotal) headerTails.push("Total")
  rows.push(slipColumns(headers[0], headerTails), "")
  for (const line of receipt.lines) {
    const name = options.showCode && line.code ? `${line.code} ${line.name}` : line.name
    const tails: string[] = []
    if (options.showQuantity) tails.push(`${quantity(line.quantity)} pcs`)
    if (options.showUnitPrice) tails.push(slipFigure(line.unitPrice))
    if (options.showLineTotal) tails.push(slipFigure(line.amount))
    rows.push(slipColumns(name, tails))
  }
  rows.push("-".repeat(slipWidth))
  if (options.showSubtotal) rows.push(slipPair("Sub Total", slipFigure(receipt.subtotal)))
  if (options.showDiscount) rows.push(slipPair("Discount", slipFigure(receipt.discount)))
  if (options.showTax) {
    const rate = receipt.taxRate && receipt.taxRate > 0 ? ` @ ${Number.isInteger(receipt.taxRate) ? receipt.taxRate : receipt.taxRate}%` : ""
    rows.push(slipPair(`GST${rate}`, slipFigure(receipt.tax)))
  }
  rows.push("-".repeat(slipWidth))
  rows.push(slipPair(`Total (${slipText(receipt.currency) || "MVR"})`, slipFigure(receipt.total)))
  const payments = receiptPayments(receipt)
  const visible = options.showPayment ? payments : []
  if (visible.length > 0) rows.push("-".repeat(slipWidth))
  for (const row of visible) rows.push(slipPair(row.label, slipFigure(row.amount)))
  rows.push("-".repeat(slipWidth))
  rows.push("")
  rows.push(slipCenter(payments.some((row) => row.label === "Outstanding" && row.amount > 0) ? "UNSETTLED" : "SETTLED"))
  rows.push("")
  if (options.footer.trim()) rows.push(...wrapSlip(options.footer).map(slipCenter))
  rows.push("", slipCenter("Powered By ComeraOS"), "", "")
  return rows.join("\n")
}

export async function printReceiptNow(receipt: ReceiptDocument) {
  const response = await fetch("/api/print/receipt", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ receipt }),
  })
  const body = (await response.json().catch(() => null)) as { error?: string } | null
  if (!response.ok) throw new Error(body?.error || "Couldn't reach the printer.")
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}

function tenderKey(method: string) {
  return method.trim().toLowerCase().replaceAll(" ", "_")
}

export function receiptPayments(receipt: ReceiptDocument) {
  const source = receipt.tenders?.length
    ? receipt.tenders
    : [{ method: receipt.payment, amount: receipt.total, tendered: receipt.tendered }]
  const rows: { label: string; amount: number }[] = []
  let collected = 0
  let credited = 0
  for (const tender of source) {
    const key = tenderKey(tender.method)
    const paid = roundMoney(Number(tender.amount) || 0)
    if (!key || paid <= 0) continue
    if (key === "on_account" || key === "credit") {
      credited += paid
      continue
    }
    if (key === "bank_transfer") {
      rows.push({ label: "Bank transfer", amount: paid })
      collected += paid
      continue
    }
    if (key === "cash") {
      const given = receipt.options.showTendered && tender.tendered != null ? roundMoney(tender.tendered) : paid
      rows.push({ label: "Cash", amount: given })
      const change = receipt.options.showTendered && tender.tendered != null ? roundMoney(Math.max(0, tender.tendered - paid)) : 0
      if (change > 0) rows.push({ label: "Change", amount: change })
      collected += paid
      continue
    }
    if (key === "card") {
      rows.push({ label: "Card", amount: paid })
      collected += paid
      continue
    }
    rows.push({ label: receiptPayment(tender.method) || "Payment", amount: paid })
    collected += paid
  }
  const outstanding = roundMoney(credited + Math.max(0, receipt.total - collected - credited))
  rows.push({ label: "Outstanding", amount: outstanding })
  return rows
}

export function receiptPayment(method: string) {
  return method
    .split(",")
    .map((part) => {
      const key = part.trim().toLowerCase().replaceAll(" ", "_")
      if (key === "cash") return "Cash"
      if (key === "card") return "Card"
      if (key === "bank_transfer" || key === "transfer") return "Transfer"
      if (key === "on_account" || key === "credit") return "Credit"
      if (key === "split") return "Split"
      return part.trim()
    })
    .filter(Boolean)
    .join(", ")
}

export function paymentLabel(method: string) {
  const labels: Record<string, string> = {
    cash: "Cash",
    card: "Card",
    bank_transfer: "Bank transfer",
    on_account: "Credit",
    split: "Split",
  }
  return labels[method] ?? method.replaceAll("_", " ")
}

export function saleReceipt(
  input: Omit<ReceiptDocument, "soldAt" | "options"> & { options?: ThermalOptions },
): ReceiptDocument {
  return {
    ...input,
    soldAt: new Date().toISOString(),
    options: input.options ?? defaultThermalOptions,
  }
}

export function sampleReceipt(input: {
  businessName: string
  address: string
  cashier: string
  register: string
  currency: string
  options: ThermalOptions
}): ReceiptDocument {
  return saleReceipt({
    businessName: input.businessName || "Your business",
    address: input.address,
    cashier: input.cashier || "Alex",
    register: input.register || "Front",
    customer: "Walk-in",
    customerPhone: "555 0100",
    customerAddress: "Front counter",
    taxRate: 8,
    billNumber: "1001",
    currency: input.currency || "USD",
    lines: [
      { name: "Espresso", code: "ESP", quantity: 2, unitPrice: 3.5, amount: 7 },
      { name: "Croissant", code: "CRS", quantity: 1, unitPrice: 4, amount: 4 },
    ],
    subtotal: 11,
    discount: 1,
    tax: 0.8,
    total: 10.8,
    payment: "Cash",
    tendered: 20,
    change: 9.2,
    tenders: [{ method: "cash", amount: 10.8, tendered: 20 }],
    options: input.options,
  })
}

const painted = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "lineHeight",
  "letterSpacing",
  "color",
  "backgroundColor",
  "textAlign",
  "whiteSpace",
  "display",
  "justifyContent",
  "alignItems",
  "gap",
  "flexDirection",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "borderTopWidth",
  "borderTopStyle",
  "borderTopColor",
  "borderRightWidth",
  "borderRightStyle",
  "borderRightColor",
  "borderBottomWidth",
  "borderBottomStyle",
  "borderBottomColor",
  "borderLeftWidth",
  "borderLeftStyle",
  "borderLeftColor",
  "width",
  "maxWidth",
  "boxSizing",
] as const

function copyPaint(from: Element, to: Element) {
  if (!(from instanceof HTMLElement) || !(to instanceof HTMLElement)) return
  const style = getComputedStyle(from)
  for (const prop of painted) to.style[prop] = style[prop]
  const fromKids = [...from.children]
  const toKids = [...to.children]
  for (let index = 0; index < fromKids.length; index += 1) {
    const child = fromKids[index]
    const next = toKids[index]
    if (child && next) copyPaint(child, next)
  }
}

export function printThermalElement(node: HTMLElement) {
  const clone = node.cloneNode(true) as HTMLElement
  copyPaint(node, clone)
  clone.removeAttribute("id")
  clone.style.border = "0"
  clone.style.margin = "0"
  clone.style.width = "80mm"
  clone.style.maxWidth = "80mm"
  clone.style.background = "#fff"
  clone.style.color = "#000"

  let root = document.getElementById("print-root")
  if (!root) {
    root = document.createElement("div")
    root.id = "print-root"
    document.body.appendChild(root)
  }
  root.replaceChildren(clone)

  let style = document.getElementById("comera-print-page")
  if (!style) {
    style = document.createElement("style")
    style.id = "comera-print-page"
    document.head.appendChild(style)
  }
  style.textContent = "@page { size: 80mm auto; margin: 0; }"
  document.body.dataset.print = "slip"

  const cleanup = () => {
    root?.replaceChildren()
    style?.remove()
    delete document.body.dataset.print
  }
  window.addEventListener("afterprint", cleanup, { once: true })
  window.print()
}

export function printDocument(mode: "thermal" | "a4") {
  if (mode === "thermal") {
    const slip = document.getElementById("thermal-receipt")
    if (slip) {
      printThermalElement(slip)
      return
    }
  }
  document.body.dataset.print = mode
  const style = document.createElement("style")
  style.id = "comera-print-page"
  style.textContent =
    mode === "thermal" ? "@page { size: 80mm auto; margin: 0; }" : "@page { size: A4; margin: 12mm; }"
  document.getElementById("comera-print-page")?.remove()
  document.head.appendChild(style)
  const cleanup = () => {
    style.remove()
    delete document.body.dataset.print
  }
  window.addEventListener("afterprint", cleanup, { once: true })
  window.print()
}
