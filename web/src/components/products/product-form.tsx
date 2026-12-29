"use client"

import { useId, useState, type ReactNode } from "react"
import Link from "next/link"
import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { money } from "@/lib/flow/format"
import { randomUUID } from "@/lib/utils"

export type Named = { id: string; name: string }
export type StoreRow = { id: string; name: string; applicable: boolean }
export type UnitRow = { id: string; name: string; factor: string; isBase: boolean; isDefault: boolean }
export type TaxRow = {
  id: string
  businessTaxId: string
  name: string
  rate: string
  rateKind: "percent" | "fixed"
  applicable: boolean
}

export function quotePrice(selling: number, taxes: TaxRow[]) {
  const lines = taxes
    .filter((tax) => tax.applicable)
    .map((tax) => {
      const rate = Number(tax.rate) || 0
      return {
        id: tax.id,
        name: tax.name || "Tax",
        rateKind: tax.rateKind,
        rate,
        amount: tax.rateKind === "percent" ? (selling * rate) / 100 : rate,
      }
    })
  const percent = lines.filter((line) => line.rateKind === "percent").reduce((sum, line) => sum + line.rate, 0)
  const fixed = lines.filter((line) => line.rateKind === "fixed").reduce((sum, line) => sum + line.rate, 0)
  const after = selling * (1 + percent / 100) + fixed
  return { lines, percent, fixed, after, taxTotal: after - selling }
}

export function taxLine(line: { name: string; rateKind: "percent" | "fixed"; rate: number; amount: number }) {
  const amount = (Math.round(line.amount * 100) / 100).toFixed(2)
  if (line.rateKind === "percent" && !line.name.includes("@")) return `${line.name} @ ${line.rate}% ${amount}`
  return `${line.name} ${amount}`
}

export function priceBeforeTax(after: number, taxes: TaxRow[]) {
  const quote = quotePrice(0, taxes)
  const divisor = 1 + quote.percent / 100
  if (divisor === 0) return 0
  return Math.max(0, (after - quote.fixed) / divisor)
}

export function trimNumber(value: number) {
  if (!Number.isFinite(value)) return ""
  return String(Math.round(value * 1_000_000) / 1_000_000)
}

export function defaultUnit(): UnitRow {
  return { id: randomUUID(), name: "each", factor: "1", isBase: true, isDefault: true }
}

export function Section({
  title,
  description,
  action,
  children,
}: {
  title: string
  description?: string
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <Card className="overflow-visible">
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      {children ? <CardContent className="grid gap-3">{children}</CardContent> : null}
    </Card>
  )
}

export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}

export function NameChoice({
  label,
  placeholder,
  value,
  options,
  onSelect,
  onCreate,
}: {
  label: string
  placeholder: string
  value: string
  options: Named[]
  onSelect: (value: string) => void
  onCreate: (name: string) => Promise<boolean>
}) {
  const nameId = useId()
  const selected = options.find((option) => option.id === value)?.name ?? ""
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState("")
  const [createOpen, setCreateOpen] = useState(false)
  const [draft, setDraft] = useState("")
  const [creating, setCreating] = useState(false)
  const shown = editing ? query : selected
  const needle = query.trim().toLowerCase()
  const matches = needle ? options.filter((option) => option.name.toLowerCase().includes(needle)) : []

  function choose(option: Named) {
    onSelect(option.id)
    setQuery("")
    setEditing(false)
  }

  async function submitCreate() {
    const next = draft.trim()
    if (!next || creating) return
    setCreating(true)
    const created = await onCreate(next)
    setCreating(false)
    if (!created) return
    setCreateOpen(false)
    setDraft("")
    setQuery("")
    setEditing(false)
  }

  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <div className="relative">
        <Input
          value={shown}
          placeholder={placeholder}
          className="pr-8"
          onFocus={() => {
            setEditing(true)
            setQuery(selected)
          }}
          onBlur={() => {
            window.setTimeout(() => setEditing(false), 120)
          }}
          onValueChange={(next) => {
            setQuery(next)
            if (!next.trim()) onSelect("")
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          className="absolute top-1/2 right-1 -translate-y-1/2"
          aria-label={`Add ${label.toLowerCase()}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setDraft("")
            setCreateOpen(true)
            setEditing(false)
          }}
        >
          <Plus />
        </Button>
        {editing && matches.length > 0 ? (
          <div className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-md">
            {matches.map((option) => (
              <button
                key={option.id}
                type="button"
                className="flex w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option)}
              >
                {option.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent overlayClassName="z-[80]" className="z-[80] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create {label}</DialogTitle>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void submitCreate()
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor={nameId}>
                <span className="text-destructive">*</span> Name
              </Label>
              <Input id={nameId} value={draft} onValueChange={setDraft} autoFocus />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating || !draft.trim()}>
                {creating ? "Creating…" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function ProductLocationsEditor({
  stores,
  onChange,
}: {
  stores: StoreRow[]
  onChange: (stores: StoreRow[]) => void
}) {
  return (
    <Section title="Product locations" description="The product can only be sold at locations marked applicable.">
      {stores.map((store) => (
        <div key={store.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
          <span>{store.name}</span>
          <span className="flex items-center gap-2 text-sm">
            {store.applicable ? "Yes" : "No"}
            <Switch
              checked={store.applicable}
              onCheckedChange={(checked) =>
                onChange(stores.map((item) => (item.id === store.id ? { ...item, applicable: checked } : item)))
              }
              aria-label={`${store.name} applicable`}
            />
          </span>
        </div>
      ))}
    </Section>
  )
}

export function ProductUnitsEditor({
  units,
  onChange,
}: {
  units: UnitRow[]
  onChange: (units: UnitRow[]) => void
}) {
  const baseName = units.find((unit) => unit.isBase)?.name || "each"

  function setBase(id: string) {
    onChange(
      units.map((unit) => ({
        ...unit,
        isBase: unit.id === id,
        factor: unit.id === id ? "1" : unit.factor,
      })),
    )
  }

  return (
    <Section title="Units of measurement">
      {units.map((unit) => (
        <div key={unit.id} className="grid gap-2 rounded-md border p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={unit.name}
              onValueChange={(value) => onChange(units.map((item) => (item.id === unit.id ? { ...item, name: value } : item)))}
              placeholder="Name"
            />
            <Input
              type="number"
              min="0.001"
              step="0.001"
              value={unit.factor}
              disabled={unit.isBase}
              onValueChange={(value) => onChange(units.map((item) => (item.id === unit.id ? { ...item, factor: value } : item)))}
              placeholder="Factor"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            1 {unit.name || "unit"} = {unit.isBase ? "1" : unit.factor || "0"} {baseName}
          </p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="base-unit" checked={unit.isBase} onChange={() => setBase(unit.id)} />
              Base unit
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={unit.isDefault}
                onChange={(event) =>
                  onChange(
                    units.map((item) => ({
                      ...item,
                      isDefault: item.id === unit.id ? event.target.checked : event.target.checked ? false : item.isDefault,
                    })),
                  )
                }
              />
              Default unit
            </label>
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(units.filter((item) => item.id !== unit.id))}>
              Remove
            </Button>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => onChange([...units, { id: randomUUID(), name: "", factor: "1", isBase: units.length === 0, isDefault: false }])}
      >
        Add unit
      </Button>
    </Section>
  )
}

export function ProductTaxesEditor({
  taxes,
  settingsHref,
  onChange,
}: {
  taxes: TaxRow[]
  settingsHref: string
  onChange: (taxes: TaxRow[]) => void
}) {
  return (
    <Section title="Product taxes" description="Rates from Business settings. Toggle the ones that apply to this product.">
      {taxes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No taxes yet.{" "}
          <Link href={settingsHref} className="text-foreground underline-offset-4 hover:underline">
            Add them in Business settings
          </Link>
          .
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Rate</TableHead>
              <TableHead>Applicable</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {taxes.map((tax) => (
              <TableRow key={tax.businessTaxId}>
                <TableCell>{tax.name}</TableCell>
                <TableCell>
                  <div>{tax.rateKind === "percent" ? `${Number(tax.rate) || 0}%` : Number(tax.rate).toFixed(2)}</div>
                  <div className="text-xs text-muted-foreground">{tax.rateKind === "percent" ? "percent" : "fixed quantity"}</div>
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-2">
                    {tax.applicable ? "Yes" : "No"}
                    <Switch
                      checked={tax.applicable}
                      onCheckedChange={(checked) =>
                        onChange(taxes.map((item) => (item.businessTaxId === tax.businessTaxId ? { ...item, applicable: checked } : item)))
                      }
                      aria-label={`${tax.name} applicable`}
                    />
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  )
}

export function ProductPricingFields({
  cost,
  price,
  taxes,
  currency,
  baseName,
  costId,
  onCost,
  onPrice,
  extra,
}: {
  cost: string
  price: string
  taxes: TaxRow[]
  currency: string
  baseName: string
  costId: string
  onCost: (value: string) => void
  onPrice: (value: string) => void
  extra?: ReactNode
}) {
  const [priceOpen, setPriceOpen] = useState(false)
  const [beforeInput, setBeforeInput] = useState("")
  const [afterInput, setAfterInput] = useState("")
  const priceQuote = quotePrice(Number(price) || 0, taxes)

  return (
    <Section title="Pricing">
      <div className="grid items-start gap-x-4 gap-y-4 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <Label htmlFor={costId}>Standard cost price for 1 {baseName}</Label>
          <Input id={costId} type="number" min="0" step="0.01" value={cost} onValueChange={onCost} />
        </div>
        <Popover
          open={priceOpen}
          onOpenChange={(open) => {
            if (open) {
              setBeforeInput(price)
              setAfterInput(trimNumber(priceQuote.after))
            }
            setPriceOpen(open)
          }}
        >
          <div className="grid content-start gap-1.5">
            <Label>Sales price for 1 {baseName}</Label>
            <PopoverTrigger
              render={<button type="button" className="grid w-full grid-cols-2 rounded-lg border bg-muted/40 px-3 py-3 text-center" />}
            >
              <span>
                <span className="block text-base tabular-nums">{money(Number(price) || 0, currency)}</span>
                <span className="text-xs tracking-wide text-muted-foreground">Before tax</span>
              </span>
              <span>
                <span className="block text-base tabular-nums">{money(priceQuote.after, currency)}</span>
                <span className="text-xs tracking-wide text-muted-foreground">After tax</span>
              </span>
            </PopoverTrigger>
          </div>
          <PopoverContent side="top" align="center" sideOffset={10} className="relative w-80 gap-3 p-4">
            <p className="font-medium">Set price</p>
            <Field label="Price" htmlFor={`${costId}-before`}>
              <Input
                id={`${costId}-before`}
                type="number"
                min="0"
                step="0.01"
                value={beforeInput}
                onValueChange={(value) => {
                  setBeforeInput(value)
                  const next = Number(value)
                  if (!Number.isFinite(next)) return
                  onPrice(value)
                  setAfterInput(trimNumber(quotePrice(next, taxes).after))
                }}
              />
              <p className="text-sm text-muted-foreground">Enter the price before tax.</p>
            </Field>
            <Field label="Price inc. tax" htmlFor={`${costId}-after`}>
              <Input
                id={`${costId}-after`}
                type="number"
                min="0"
                step="0.01"
                value={afterInput}
                onValueChange={(value) => {
                  setAfterInput(value)
                  const next = Number(value)
                  if (!Number.isFinite(next)) return
                  const before = priceBeforeTax(next, taxes)
                  onPrice(trimNumber(before))
                  setBeforeInput(trimNumber(before))
                }}
              />
              <p className="text-sm text-muted-foreground">Enter the final price after tax.</p>
            </Field>
            <Field label="Taxes" htmlFor={`${costId}-tax`}>
              <Input id={`${costId}-tax`} value={trimNumber(priceQuote.taxTotal)} readOnly />
              <div className="text-sm text-muted-foreground">
                {priceQuote.lines.length === 0
                  ? "No applicable taxes."
                  : priceQuote.lines.map((line) => <div key={line.id}>{taxLine(line)}</div>)}
              </div>
            </Field>
            <div className="grid grid-cols-2 rounded-lg border px-3 py-3 text-center">
              <span>
                <span className="block text-base tabular-nums">{money(Number(price) || 0, currency)}</span>
                <span className="text-xs tracking-wide text-muted-foreground">Before tax</span>
              </span>
              <span>
                <span className="block text-base tabular-nums">{money(priceQuote.after, currency)}</span>
                <span className="text-xs tracking-wide text-muted-foreground">After tax</span>
              </span>
            </div>
            <span aria-hidden className="absolute top-full left-1/2 -translate-x-1/2 border-x-8 border-t-8 border-x-transparent border-t-popover" />
          </PopoverContent>
        </Popover>
        <p className="-mt-2 text-sm text-muted-foreground sm:col-span-2">A separate weighted average cost will be tracked per location.</p>
        {extra}
      </div>
    </Section>
  )
}
