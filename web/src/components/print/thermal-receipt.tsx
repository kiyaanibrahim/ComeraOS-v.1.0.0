import type { Ref } from "react"

import { quantity } from "@/lib/flow/format"
import { receiptPayments, receiptStamp, type ReceiptDocument, type ReceiptLine } from "@/lib/print/receipt"

function Rule() {
  return <div className="my-2 border-t border-black" />
}

function Amount({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-end gap-6 font-bold" : "flex justify-end gap-6"}>
      <span>{label}</span>
      <span className="min-w-16 text-right tabular-nums">{value}</span>
    </div>
  )
}

function figure(value: number) {
  return value.toFixed(2)
}

export function ThermalReceipt({
  receipt,
  printable = false,
  paperRef,
  annotate = false,
}: {
  receipt: ReceiptDocument
  printable?: boolean
  paperRef?: Ref<HTMLDivElement>
  annotate?: boolean
}) {
  const options = receipt.options
  const stamp = receiptStamp(receipt.soldAt, receipt.timeZone)
  const rate = receipt.taxRate && receipt.taxRate > 0 ? ` @ ${Number.isInteger(receipt.taxRate) ? receipt.taxRate : receipt.taxRate}%` : ""
  const payments = receiptPayments(receipt)
  const visiblePayments = options.showPayment ? payments : []
  const settled = !payments.some((row) => row.label === "Outstanding" && row.amount > 0)
  const columns: { label: string; value: (line: ReceiptLine) => string }[] = [
    {
      label: "Item",
      value: (line) => (options.showCode && line.code ? `${line.code} ${line.name}` : line.name),
    },
  ]
  if (options.showQuantity) columns.push({ label: "Qty", value: (line) => `${quantity(line.quantity)} pcs` })
  if (options.showUnitPrice) columns.push({ label: "Price", value: (line) => figure(line.unitPrice) })
  if (options.showLineTotal) columns.push({ label: "Total", value: (line) => figure(line.amount) })
  const grid = columns.map((_, index) => (index === 0 ? "minmax(0,1fr)" : "4.2rem")).join(" ")
  const showRegister = options.showRegister && Boolean(receipt.register)
  const showCashier = options.showCashier && Boolean(receipt.cashier)

  return (
    <div
      ref={paperRef}
      id={printable ? "thermal-receipt" : undefined}
      className="mx-auto w-[80mm] max-w-full border border-neutral-300 bg-white px-4 py-5 text-[11px] leading-snug text-black"
    >
      <p className="text-center text-[13px] font-bold">{receipt.businessName}</p>
      <p className="text-center text-[13px] font-bold">Sales Receipt</p>
      {options.showAddress ? (
        receipt.address ? (
          <p className="mt-1 text-center">{receipt.address}</p>
        ) : annotate ? (
          <p className="mt-1 text-center text-neutral-500">No address saved</p>
        ) : null
      ) : null}
      <Rule />
      {showRegister || options.showDate ? (
        <div className="flex items-baseline justify-between gap-3">
          {showRegister ? <p className="whitespace-nowrap">Register: {receipt.register}</p> : <span />}
          {options.showDate ? <p className="whitespace-nowrap">Date: {stamp.date}</p> : null}
        </div>
      ) : null}
      {showCashier || options.showDate ? (
        <div className="flex items-baseline justify-between gap-3">
          {showCashier ? <p className="whitespace-nowrap">Cashier: {receipt.cashier}</p> : <span />}
          {options.showDate ? <p className="whitespace-nowrap">Time: {stamp.time}</p> : null}
        </div>
      ) : null}
      {options.showCustomer ? (
        <div className={showRegister || showCashier ? "mt-3" : undefined}>
          <p className="font-semibold">Customer</p>
          {receipt.customer ? <p>Name: {receipt.customer}</p> : null}
          {receipt.customerPhone ? <p>Mobile: {receipt.customerPhone}</p> : null}
          {receipt.customerAddress ? <p>Address: {receipt.customerAddress}</p> : null}
        </div>
      ) : null}
      <p className="mt-3">Type: sale</p>
      {options.showBillNumber && receipt.billNumber ? <p>Invoice: {receipt.billNumber}</p> : null}
      <Rule />
      <div className="grid gap-2 font-semibold" style={{ gridTemplateColumns: grid }}>
        {columns.map((column, index) => (
          <span key={column.label} className={index === 0 ? undefined : "text-right"}>
            {column.label}
          </span>
        ))}
      </div>
      <div className="mt-2 flex flex-col gap-2">
        {receipt.lines.map((line, index) => (
          <div key={`${line.name}-${index}`} className="grid gap-2" style={{ gridTemplateColumns: grid }}>
            {columns.map((column, columnIndex) => (
              <span key={column.label} className={columnIndex === 0 ? undefined : "text-right tabular-nums"}>
                {column.value(line)}
              </span>
            ))}
          </div>
        ))}
      </div>
      <Rule />
      {options.showSubtotal ? <Amount label="Sub Total" value={figure(receipt.subtotal)} /> : null}
      {options.showDiscount ? <Amount label="Discount" value={figure(receipt.discount)} /> : null}
      {options.showTax ? <Amount label={`GST${rate}`} value={figure(receipt.tax)} /> : null}
      <Rule />
      <Amount label={`Total (${receipt.currency || "MVR"})`} value={figure(receipt.total)} strong />
      {visiblePayments.length > 0 ? <Rule /> : null}
      {visiblePayments.map((row, index) => (
        <Amount key={`${row.label}-${index}`} label={row.label} value={figure(row.amount)} strong={row.label === "Outstanding"} />
      ))}
      <Rule />
      <p className="mt-3 text-center text-xs font-bold">{settled ? "SETTLED" : "UNSETTLED"}</p>
      {options.footer.trim() ? <p className="mt-3 text-center text-[8px]">{options.footer.trim()}</p> : null}
      <p className="mt-2 text-center text-[8px]">Powered By ComeraOS</p>
    </div>
  )
}
