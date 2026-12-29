"use client"

import { useEffect, useState } from "react"
import { DownloadIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { reportExportHref, type ReportDef, type ReportField } from "@/lib/reports/catalog"
import type { ReportsDeskData } from "@/lib/reports/desk"
import { reportQuery, type ReportRange } from "@/lib/reports/range"
import { cn } from "cn"

function FieldSelect({
  label,
  optional,
  value,
  placeholder,
  items,
  onChange,
}: {
  label: string
  optional?: boolean
  value: string
  placeholder: string
  items: { id: string; name: string }[]
  onChange: (value: string | null) => void
}) {
  const map = {
    all: placeholder,
    ...Object.fromEntries(items.map((item) => [item.id, item.name])),
  }
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">
        {label}
        {optional ? <span className="ml-1 font-normal text-muted-foreground">(optional)</span> : null}
      </span>
      <Select
        value={value}
        items={map}
        onValueChange={(next) => {
          if (!next) return
          onChange(next === "all" ? null : next)
        }}
      >
        <SelectTrigger className="h-10 w-full bg-background">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{placeholder}</SelectItem>
          {items.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  )
}

async function downloadReport(href: string) {
  const response = await fetch(href)
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(payload?.error || "Could not download this report.")
  }
  const blob = await response.blob()
  const header = response.headers.get("Content-Disposition") ?? ""
  const match = header.match(/filename="([^"]+)"/)
  const name = match?.[1] ?? "report"
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export function ReportDrawer({
  open,
  report,
  desk,
  range,
  onRange,
  onClose,
}: {
  open: boolean
  report: (ReportDef & { group: string }) | null
  desk: ReportsDeskData
  range: ReportRange
  onRange: (range: ReportRange) => void
  onClose: () => void
}) {
  const [downloading, setDownloading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!report) return null
  const active = report

  const query = reportQuery(range, active.filter)
  const placeItems = desk.places

  function renderField(item: ReportField) {
    if (item.missing) {
      return (
        <div key={item.id} className="flex flex-col gap-1">
          <p className="text-sm font-medium">
            {item.label}
            {item.optional ? <span className="ml-1 font-normal text-muted-foreground">(optional)</span> : null}
          </p>
          <p className="text-sm text-muted-foreground">{item.missing}</p>
        </div>
      )
    }

    if (item.id === "day" || item.id === "expiredFrom" || item.id === "dateInclusive") {
      return (
        <label key={item.id} className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{item.label}</span>
          <Input
            type="date"
            value={range.day}
            className="h-10 bg-background"
            onChange={(event) => onRange({ ...range, day: event.target.value })}
          />
        </label>
      )
    }

    if (item.id === "period" || item.id === "expiryPeriod") {
      return (
        <div key={item.id} className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{item.label}</span>
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="date"
              value={range.from}
              className="h-10 bg-background"
              onChange={(event) => onRange({ ...range, from: event.target.value })}
            />
            <Input
              type="date"
              value={range.to}
              className="h-10 bg-background"
              onChange={(event) => onRange({ ...range, to: event.target.value })}
            />
          </div>
        </div>
      )
    }

    if (item.id === "tin") {
      return (
        <div key={item.id} className="flex flex-col gap-1">
          <p className="text-sm font-medium">{item.label}</p>
          <p className="text-sm text-muted-foreground">{desk.taxId || "No TIN is saved in business settings."}</p>
        </div>
      )
    }

    if (item.id === "dateType") {
      return (
        <div key={item.id} className="flex flex-col gap-1">
          <p className="text-sm font-medium">
            {item.label}
            <span className="ml-1 font-normal text-muted-foreground">(optional)</span>
          </p>
          <p className="text-sm text-muted-foreground">Issued date</p>
        </div>
      )
    }

    if (item.id === "outlet" || item.id === "locations" || item.id === "outlets") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          value={range.location ?? "all"}
          placeholder={item.id === "outlet" ? "All outlets" : "All locations"}
          items={placeItems}
          onChange={(value) => onRange({ ...range, location: value })}
        />
      )
    }

    if (item.id === "goodsFrom") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          value={range.goodsFrom ?? "all"}
          placeholder="Choose"
          items={placeItems}
          onChange={(value) => onRange({ ...range, goodsFrom: value })}
        />
      )
    }

    if (item.id === "goodsTo") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          value={range.goodsTo ?? "all"}
          placeholder="Choose"
          items={placeItems}
          onChange={(value) => onRange({ ...range, goodsTo: value })}
        />
      )
    }

    if (item.id === "categories") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          optional={item.optional}
          value={range.category ?? "all"}
          placeholder="All categories"
          items={desk.categories}
          onChange={(value) => onRange({ ...range, category: value })}
        />
      )
    }

    if (item.id === "brands") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          optional
          value={range.brand ?? "all"}
          placeholder="All brands"
          items={desk.brands}
          onChange={(value) => onRange({ ...range, brand: value })}
        />
      )
    }

    if (item.id === "supplier") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          optional
          value={range.supplier ?? "all"}
          placeholder="All suppliers"
          items={desk.suppliers}
          onChange={(value) => onRange({ ...range, supplier: value })}
        />
      )
    }

    if (item.id === "customer") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          optional
          value={range.customer ?? "all"}
          placeholder="All customers"
          items={desk.customers}
          onChange={(value) => onRange({ ...range, customer: value })}
        />
      )
    }

    if (item.id === "user") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          optional
          value={range.user ?? "all"}
          placeholder="All users"
          items={desk.users}
          onChange={(value) => onRange({ ...range, user: value })}
        />
      )
    }

    if (item.id === "stockAvailability" || item.id === "stocks" || item.id === "reportType") {
      const options =
        item.id === "reportType"
          ? [{ id: "annual", name: "Annual Aging Report" }]
          : [
              { id: "in", name: "In stock" },
              { id: "out", name: "Out of stock" },
            ]
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          value={range.stock ?? "all"}
          placeholder="Choose"
          items={options}
          onChange={(value) => onRange({ ...range, stock: value })}
        />
      )
    }

    if (item.id === "stockChangeTypes") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          value={range.change ?? "all"}
          placeholder="Choose"
          items={desk.changeTypes.map((reason) => ({ id: reason, name: reason.replaceAll("_", " ") }))}
          onChange={(value) => onRange({ ...range, change: value })}
        />
      )
    }

    if (item.id === "deletedProducts") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          optional
          value={range.deleted ? "included" : "all"}
          placeholder="Not included"
          items={[{ id: "included", name: "Included" }]}
          onChange={(value) => onRange({ ...range, deleted: value === "included" })}
        />
      )
    }

    if (item.id === "purchaseOrderStatus") {
      return (
        <FieldSelect
          key={item.id}
          label={item.label}
          value={range.status ?? "all"}
          placeholder="Choose"
          items={desk.purchaseStatuses.map((status) => ({ id: status, name: status.replaceAll("_", " ") }))}
          onChange={(value) => onRange({ ...range, status: value })}
        />
      )
    }

    if (item.id === "transferStatuses") {
      return (
        <div key={item.id} className="flex flex-col gap-1">
          <p className="text-sm font-medium">{item.label}</p>
          <p className="text-sm text-muted-foreground">Issued transfers</p>
        </div>
      )
    }

    return null
  }

  return (
    <div className={cn("fixed inset-0 z-50", open ? "pointer-events-auto" : "pointer-events-none")} aria-hidden={!open}>
      <button
        type="button"
        aria-label="Close report"
        onClick={onClose}
        className={cn(
          "absolute inset-x-0 top-12 bottom-0 bg-black/25 transition-opacity duration-200",
          open ? "opacity-100" : "opacity-0",
        )}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-drawer-title"
        inert={!open}
        className={cn(
          "absolute top-12 right-0 bottom-0 flex w-full max-w-[520px] flex-col border-l bg-background shadow-xl transition-transform duration-200 ease-out",
          open ? "translate-x-0" : "translate-x-full",
        )}
      >
        <header className="flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="min-w-0">
            <h2 id="report-drawer-title" className="font-heading text-lg font-medium tracking-tight">
              {active.title}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{active.description}</p>
          </div>
          <Button type="button" variant="outline" size="icon-sm" onClick={onClose} aria-label="Close">
            <XIcon />
          </Button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-muted/40 p-4">
          {active.fields.length > 0 ? (
            <section className="rounded-xl border bg-card p-4">
              <h3 className="mb-4 text-base font-medium">What to include</h3>
              <div className="flex flex-col gap-4">{active.fields.map(renderField)}</div>
            </section>
          ) : null}
          {active.missing && active.missing.length > 0 ? (
            <section className="rounded-xl border bg-card p-4">
              <h3 className="mb-2 text-sm font-medium">Missing data</h3>
              <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                {active.missing.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="rounded-xl border bg-card p-4">
            <h3 className="mb-3 text-base font-medium">Download</h3>
            {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
            <ul className="flex flex-col gap-2">
              {active.formats.map((format) => {
                const key = `${format.kind}-${format.id}`
                return (
                  <li key={key} className="flex items-center gap-3 rounded-lg border bg-background px-3 py-2.5">
                    <span className="inline-flex min-w-11 justify-center rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground">
                      {format.kind}
                    </span>
                    <span className="min-w-0 flex-1 text-sm">{format.label}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={downloading === key}
                      onClick={() => {
                        setError(null)
                        setDownloading(key)
                        void downloadReport(reportExportHref(desk.businessKey, active.slug, format.id, query, format.kind))
                          .catch((caught: unknown) => {
                            setError(caught instanceof Error ? caught.message : "Could not download this report.")
                          })
                          .finally(() => setDownloading(null))
                      }}
                    >
                      <DownloadIcon />
                      {downloading === key ? "Saving" : "Download"}
                    </Button>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  )
}
