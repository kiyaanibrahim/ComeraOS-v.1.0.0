"use client"

import { Fragment, useEffect } from "react"
import { Copy, Ellipsis, Printer, XIcon } from "lucide-react"

import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { money, quantity } from "@/lib/flow/format"
import { paymentLabel } from "@/lib/print/receipt"

export type BillLineView = {
  id: string
  description: string
  code: string
  quantity: number
  unitPrice: number
  unitCost: number
  lineTax: number
  total: number
}

export type BillPaymentView = {
  id: string
  method: string
  amount: number
  createdAt: string
  status: string
}

export type BillSheetBill = {
  id: string
  number: string
  status: string
  subtotal: number
  discount: number
  tax: number
  total: number
  createdAt: string
  issuedAt: string | null
  updatedAt: string
}

function zone(timeZone: string) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone })
    return timeZone
  } catch {
    return "UTC"
  }
}

export function billWhen(value: string | null, timeZone: string) {
  if (!value) return "—"
  return new Date(value).toLocaleString("en-GB", {
    timeZone: zone(timeZone),
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

function Note({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5">{value}</p>
      {detail ? <p className="text-xs text-muted-foreground">{detail}</p> : null}
    </div>
  )
}

function taxLabel(subtotal: number, discount: number, tax: number) {
  const base = subtotal - discount
  if (tax <= 0 || base <= 0) return "Tax"
  const rate = Math.round((tax / base) * 10000) / 100
  if (!Number.isFinite(rate) || rate <= 0) return "Tax"
  const shown = Number.isInteger(rate) ? String(rate) : String(rate)
  return `Tax @ ${shown}%`
}

const lineGrid = "grid w-full"
const lineColumns = {
  gridTemplateColumns: "1.75rem max-content 4.5rem minmax(5.5rem,1fr) minmax(6.5rem,1fr) minmax(6.5rem,1fr) minmax(6.5rem,1fr) 6.25rem",
  columnGap: "1.25rem",
} as const

export function BillSheet({
  open,
  onOpenChange,
  bill,
  loading,
  currency,
  timeZone,
  customerName,
  customerPhone,
  creditLimit,
  creditOutstanding,
  lines,
  payments,
  place,
  registerName,
  cashier,
  onCopyLink,
  onPrintInvoice,
  onThermalPrint,
  onReturn,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  bill: BillSheetBill | null
  loading: boolean
  currency: string
  timeZone: string
  customerName: string
  customerPhone: string | null
  creditLimit: number | null
  creditOutstanding: number | null
  lines: BillLineView[]
  payments: BillPaymentView[]
  place: string
  registerName: string
  cashier: string
  onCopyLink?: () => void
  onPrintInvoice?: () => void
  onThermalPrint?: () => void
  onReturn?: () => void
}) {
  useEffect(() => {
    if (!open || !onPrintInvoice) return
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
        event.preventDefault()
        onPrintInvoice?.()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onPrintInvoice, open])

  const collectedPayments = payments.filter((row) => row.status !== "failed")
  const settledAt = collectedPayments.map((row) => row.createdAt).sort().at(-1)
  const initial = customerName.trim().charAt(0).toUpperCase() || "W"
  const available = creditLimit === null || creditOutstanding === null ? null : creditLimit - creditOutstanding
  const soldAt = registerName && registerName !== "Register" ? registerName : place || registerName || "—"
  const paymentSummary = collectedPayments.length === 0 ? "No payment yet" : [...new Set(collectedPayments.map((row) => paymentLabel(row.method)))].join(", ")

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-5xl"
      >
        <SheetHeader className="sticky top-0 z-10 border-b bg-popover px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <SheetTitle className="text-lg">{bill?.number ?? "Bill"}</SheetTitle>
              <SheetDescription>
                {customerName}
                {place ? ` · ${place}` : ""}
              </SheetDescription>
            </div>
            {bill && !loading ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={onCopyLink}>
                  <Copy />
                  Copy E-Bill URL
                </Button>
                <Button type="button" size="sm" onClick={onPrintInvoice}>
                  Standard Invoice
                  <span className="hidden text-primary-foreground/70 sm:inline">Ctrl + P</span>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button type="button" size="icon-sm" variant="outline" aria-label="More bill actions" />}>
                    <Ellipsis />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-44">
                    <DropdownMenuItem onClick={onThermalPrint}>
                      <Printer />
                      Thermal Print
                    </DropdownMenuItem>
                    {onReturn ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={onReturn}>Return</DropdownMenuItem>
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
                <SheetClose render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Close" />}>
                  <XIcon />
                </SheetClose>
              </div>
            ) : (
              <SheetClose render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Close" />}>
                <XIcon />
              </SheetClose>
            )}
          </div>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-5 py-4">
          {loading || !bill ? (
            <p className="text-sm text-muted-foreground">Loading bill…</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <section className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-medium">Details</h2>
                    <StatusBadge status={bill.status === "paid" ? "paid" : bill.status === "void" ? "void" : "open"} label={bill.status === "paid" ? "Paid" : bill.status === "void" ? "Void" : "Credit"} />
                  </div>
                  <p className="text-2xl font-medium tabular-nums">{money(bill.total, currency)}</p>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <Note label="Sold at" value={soldAt} detail={place && place !== soldAt ? place : undefined} />
                    <Note label="Payment" value={paymentSummary} />
                  </div>
                </section>
                <section className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                  <h2 className="font-medium">Timestamps</h2>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <Note label="Bill date" value={billWhen(bill.issuedAt ?? bill.createdAt, timeZone)} />
                    <Note label="Created" value={billWhen(bill.createdAt, timeZone)} detail={cashier || undefined} />
                    <Note label="Settled" value={settledAt ? billWhen(settledAt, timeZone) : "Not settled"} />
                    <Note label="Updated" value={billWhen(bill.updatedAt, timeZone)} />
                  </div>
                </section>
              </div>

              <section className="overflow-hidden rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                <div className="overflow-x-auto">
                  <div className={lineGrid} style={lineColumns}>
                    {["#", "Product", "Qty", "Total tax", "Unit cost", "Sales price", "Total cost", "Total"].map((label, index) => (
                      <span key={label} className={`border-b pb-2 text-xs text-muted-foreground ${index > 1 ? "text-right" : ""}`}>
                        {label}
                      </span>
                    ))}
                    {lines.length === 0 ? <p className="col-span-8 py-3 text-sm text-muted-foreground">No lines on this bill.</p> : null}
                    {lines.map((line, index) => (
                      <Fragment key={line.id}>
                        <span className="border-b py-2.5 text-sm tabular-nums text-muted-foreground">{index + 1}</span>
                        <span className="border-b py-2.5 text-sm">
                          <span className="block">{line.description}</span>
                          {line.code ? <span className="block text-xs text-muted-foreground">{line.code}</span> : null}
                        </span>
                        <span className="border-b py-2.5 text-right text-sm tabular-nums">{quantity(line.quantity)} pcs</span>
                        <span className="border-b py-2.5 text-right text-sm tabular-nums">{money(line.lineTax, currency)}</span>
                        <span className="border-b py-2.5 text-right text-sm tabular-nums">{money(line.unitCost, currency)}</span>
                        <span className="border-b py-2.5 text-right text-sm tabular-nums">{money(line.unitPrice, currency)}</span>
                        <span className="border-b py-2.5 text-right text-sm tabular-nums">{money(line.unitCost * line.quantity, currency)}</span>
                        <span className="border-b py-2.5 text-right text-sm tabular-nums">{money(line.total, currency)}</span>
                      </Fragment>
                    ))}
                    {(
                      [
                        ["Subtotal", money(bill.subtotal, currency), false],
                        ["Discount", money(bill.discount, currency), false],
                        [taxLabel(bill.subtotal, bill.discount, bill.tax), money(bill.tax, currency), false],
                        ["Total", money(bill.total, currency), true],
                      ] as const
                    ).map(([label, value, strong], index) => (
                      <Fragment key={label}>
                        <span className={`col-span-7 text-right text-sm text-muted-foreground ${index === 0 ? "pt-3 pb-1" : strong ? "pt-2 pb-0 font-medium" : "py-1"}`}>{label}</span>
                        <span className={`text-right text-sm tabular-nums ${index === 0 ? "pt-3 pb-1" : strong ? "pt-2 pb-0 font-medium" : "py-1"}`}>{value}</span>
                      </Fragment>
                    ))}
                  </div>
                </div>
              </section>

              <div className="grid gap-3 sm:grid-cols-2">
                <section className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                  <h2 className="font-medium">Customer</h2>
                  {customerName === "Walk-in" ? (
                    <p className="text-sm text-muted-foreground">Walk-in</p>
                  ) : (
                    <>
                      <div className="flex items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
                          {initial}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium">{customerName}</p>
                          {customerPhone ? <p className="text-sm text-muted-foreground">{customerPhone}</p> : null}
                        </div>
                      </div>
                      {creditLimit !== null ? (
                        <div className="grid grid-cols-3 gap-2 text-sm">
                          <div>
                            <dt className="text-xs text-muted-foreground">Credit limit</dt>
                            <dd className="tabular-nums">{money(creditLimit, currency)}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-muted-foreground">Outstanding</dt>
                            <dd className="tabular-nums">{creditOutstanding === null ? "—" : money(creditOutstanding, currency)}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-muted-foreground">Available</dt>
                            <dd className="tabular-nums">{available === null ? "—" : money(available, currency)}</dd>
                          </div>
                        </div>
                      ) : null}
                    </>
                  )}
                </section>
                <section className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                  <h2 className="font-medium">Payments</h2>
                  {payments.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No payments recorded.</p>
                  ) : (
                    <div className="flex flex-col gap-2 text-sm">
                      {payments.map((payment) => (
                        <div key={payment.id} className="flex items-baseline justify-between gap-3">
                          <div className="min-w-0">
                            <p>{paymentLabel(payment.method)}</p>
                            <p className="text-xs text-muted-foreground">{billWhen(payment.createdAt, timeZone)}</p>
                          </div>
                          <span className="tabular-nums">{money(payment.amount, currency)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function BillInvoice({
  bill,
  currency,
  timeZone,
  customerName,
  lines,
  payments,
  place,
  registerName,
}: {
  bill: BillSheetBill
  currency: string
  timeZone: string
  customerName: string
  lines: BillLineView[]
  payments: BillPaymentView[]
  place: string
  registerName: string
}) {
  return (
    <div id="session-print" className="hidden">
      <p className="text-lg font-medium">{bill.number}</p>
      <p>
        {customerName}
        {place ? ` · ${place}` : ""}
        {registerName ? ` · ${registerName}` : ""}
      </p>
      <p>{billWhen(bill.issuedAt ?? bill.createdAt, timeZone)}</p>
      {lines.map((line) => (
        <p key={line.id}>
          {line.description} · {quantity(line.quantity)} · {money(line.total, currency)}
        </p>
      ))}
      <p>Subtotal {money(bill.subtotal, currency)}</p>
      <p>Discount {money(bill.discount, currency)}</p>
      <p>Tax {money(bill.tax, currency)}</p>
      <p>Total {money(bill.total, currency)}</p>
      {payments.map((payment) => (
        <p key={payment.id}>
          {paymentLabel(payment.method)} {money(payment.amount, currency)}
        </p>
      ))}
    </div>
  )
}
