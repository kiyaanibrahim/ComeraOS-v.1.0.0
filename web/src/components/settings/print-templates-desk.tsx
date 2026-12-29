"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { XIcon } from "lucide-react"

import { ThermalReceipt } from "@/components/print/thermal-receipt"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { TableSkeleton, useListReady } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { useBusiness } from "@/lib/flow/use-business"
import {
  addressLine,
  defaultThermalOptions,
  parseThermalOptions,
  printReceiptNow,
  sampleReceipt,
  type ReceiptTender,
  type TemplateKind,
  type ThermalOptions,
} from "@/lib/print/receipt"
import type { Json } from "@/lib/supabase/database.types"

type TemplateRow = {
  kind: TemplateKind
  name: string
  paper: string
  detail: string
  isDefault: boolean
  options: ThermalOptions
}

const catalog: TemplateRow[] = [
  {
    kind: "thermal",
    name: "Receipt",
    paper: "Thermal receipt (80mm)",
    detail: "Fits an 80mm roll. Print sends this slip to the thermal printer.",
    isDefault: true,
    options: defaultThermalOptions,
  },
  {
    kind: "a4",
    name: "Tax invoice",
    paper: "A4 invoice",
    detail: "A4 invoices come later. Receipts print on the 80mm template.",
    isDefault: false,
    options: defaultThermalOptions,
  },
  {
    kind: "a5",
    name: "Tax invoice",
    paper: "A5 invoice",
    detail: "A5 invoices come later. Receipts print on the 80mm template.",
    isDefault: false,
    options: defaultThermalOptions,
  },
]

const headerOptions: { key: keyof ThermalOptions; label: string; detail: string }[] = [
  { key: "showAddress", label: "Business address", detail: "The address saved on Locations." },
  { key: "showCashier", label: "Cashier name", detail: "The person who took the sale." },
  { key: "showRegister", label: "Register name", detail: "The till this sale was rung on." },
  { key: "showCustomer", label: "Customer", detail: "Walk-in when no customer is attached." },
  { key: "showDate", label: "Date and time", detail: "When the sale was completed." },
  { key: "showBillNumber", label: "Bill number", detail: "The receipt number." },
]

const columnOptions: { key: keyof ThermalOptions; label: string; detail: string }[] = [
  { key: "showCode", label: "Code", detail: "The SKU beside the item name." },
  { key: "showQuantity", label: "Quantity", detail: "How many of the item." },
  { key: "showUnitPrice", label: "Unit price", detail: "The price of one unit." },
  { key: "showLineTotal", label: "Line total", detail: "Quantity times the unit price." },
]

const previewMethods = {
  cash: "Cash",
  card: "Card",
  bank_transfer: "Bank transfer",
  on_account: "Credit",
} as const

type PreviewMethod = keyof typeof previewMethods

const previewSamples: Record<PreviewMethod, { payment: string; tendered: number | null; change: number | null; tenders: ReceiptTender[] }> = {
  cash: { payment: "Cash", tendered: 20, change: 9.2, tenders: [{ method: "cash", amount: 10.8, tendered: 20 }] },
  card: { payment: "Card", tendered: null, change: null, tenders: [{ method: "card", amount: 10.8 }] },
  bank_transfer: { payment: "Bank transfer", tendered: null, change: null, tenders: [{ method: "bank_transfer", amount: 10.8 }] },
  on_account: { payment: "Credit", tendered: null, change: null, tenders: [{ method: "on_account", amount: 10.8 }] },
}

const totalOptions: { key: keyof ThermalOptions; label: string; detail: string }[] = [
  { key: "showSubtotal", label: "Subtotal", detail: "Before discount and tax." },
  { key: "showDiscount", label: "Discount", detail: "Shown when the sale has a discount." },
  { key: "showTax", label: "Tax", detail: "Shown when the sale has tax." },
  { key: "showPayment", label: "Payment method", detail: "Cash, card, or transfer." },
  { key: "showTendered", label: "Tendered and change", detail: "Cash given, and the change due." },
]

function OptionRow({
  id,
  label,
  detail,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string
  label: string
  detail: string
  checked: boolean
  disabled: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </div>
  )
}

function OptionList({
  title,
  detail,
  rows,
  options,
  disabled,
  onChange,
}: {
  title: string
  detail: string
  rows: { key: keyof ThermalOptions; label: string; detail: string }[]
  options: ThermalOptions
  disabled: boolean
  onChange: (key: keyof ThermalOptions, checked: boolean) => void
}) {
  return (
    <section className="border-t pt-4">
      <h2 className="text-sm font-medium">{title}</h2>
      <p className="text-sm text-muted-foreground">{detail}</p>
      {rows.map((row) => (
        <OptionRow
          key={row.key}
          id={`print-${row.key}`}
          label={row.label}
          detail={row.detail}
          checked={Boolean(options[row.key])}
          disabled={disabled}
          onCheckedChange={(checked) => onChange(row.key, checked)}
        />
      ))}
    </section>
  )
}

export function PrintTemplatesDesk({ businessKey }: { businessKey: string }) {
  const { supabase, business } = useBusiness(businessKey)
  const { ready: listReady, markReady } = useListReady(business?.id)
  const canManage = useCanManage(supabase, business?.id ?? null)
  const [rows, setRows] = useState<TemplateRow[]>(catalog)
  const [kind, setKind] = useState<TemplateKind | null>("thermal")
  const [address, setAddress] = useState("")
  const [cashier, setCashier] = useState("")
  const [registerName, setRegisterName] = useState("")
  const [saving, setSaving] = useState(false)
  const [invoicePrefix, setInvoicePrefix] = useState("")
  const [orderPrefix, setOrderPrefix] = useState("")
  const [savingPrefixes, setSavingPrefixes] = useState(false)
  const [previewMethod, setPreviewMethod] = useState<PreviewMethod>("cash")
  const paperRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    if (!business) return
    const [templateRes, settingsRes, registerRes, userRes] = await Promise.all([
      supabase.from("print_templates").select("kind, name, options").eq("business_id", business.id),
      supabase.from("business_settings").select("address, invoice_prefix, order_prefix").eq("business_id", business.id).maybeSingle(),
      supabase.from("registers").select("name").eq("business_id", business.id).order("name").limit(1),
      supabase.auth.getUser(),
    ])
    if (templateRes.error) toast.error(templateRes.error.message)
    const saved = new Map((templateRes.data ?? []).map((row) => [row.kind, row]))
    setRows(
      catalog.map((item) => {
        const row = saved.get(item.kind)
        return {
          ...item,
          name: row?.name?.trim() || item.name,
          options: item.kind === "thermal" ? parseThermalOptions(row?.options) : item.options,
        }
      }),
    )
    if (!settingsRes.error) {
      setAddress(addressLine(settingsRes.data?.address))
      setInvoicePrefix(settingsRes.data?.invoice_prefix ?? "")
      setOrderPrefix(settingsRes.data?.order_prefix ?? "")
    }
    if (!registerRes.error) setRegisterName(registerRes.data?.[0]?.name ?? "")
    const userId = userRes.data.user?.id
    if (userId) {
      const profile = await supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle()
      if (!profile.error) setCashier(profile.data?.display_name ?? "")
    }
  }, [business, supabase])

  useEffect(() => {
    if (!business) return
    let cancelled = false
    void (async () => {
      try {
        await load()
      } finally {
        if (!cancelled) markReady()
      }
    })()
    return () => {
      cancelled = true
    }
  }, [business, load, markReady])

  const selected = rows.find((row) => row.kind === kind) ?? null

  function patchRow(nextKind: TemplateKind, patch: Partial<TemplateRow>) {
    setRows((current) => current.map((row) => (row.kind === nextKind ? { ...row, ...patch } : row)))
  }

  function patchOption(key: keyof ThermalOptions, value: boolean | string) {
    if (!selected) return
    patchRow(selected.kind, { options: { ...selected.options, [key]: value } })
  }

  async function savePrefixes() {
    if (!business || !canManage) return
    setSavingPrefixes(true)
    const { error } = await supabase
      .from("business_settings")
      .update({
        invoice_prefix: invoicePrefix.trim() || "INV",
        order_prefix: orderPrefix.trim() || "ORD",
      })
      .eq("business_id", business.id)
    setSavingPrefixes(false)
    if (error) {
      toast.error(error.message)
      return
    }
    setInvoicePrefix(invoicePrefix.trim() || "INV")
    setOrderPrefix(orderPrefix.trim() || "ORD")
    toast.success("Prefixes saved.")
  }

  async function save() {
    if (!business || !selected || !canManage) return
    const name = selected.name.trim()
    if (!name) {
      toast.error("Give the template a name.")
      return
    }
    setSaving(true)
    if (selected.kind === "thermal") {
      const cleared = await supabase
        .from("print_templates")
        .update({ is_default: false })
        .eq("business_id", business.id)
        .eq("is_default", true)
      if (cleared.error) {
        setSaving(false)
        toast.error(cleared.error.message)
        return
      }
    }
    const { error } = await supabase.from("print_templates").upsert(
      {
        business_id: business.id,
        kind: selected.kind,
        name,
        paper: selected.paper,
        is_default: selected.kind === "thermal",
        options: (selected.kind === "thermal" ? selected.options : {}) as NonNullable<Json>,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "business_id,kind" },
    )
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Template saved.")
    await load()
  }

  const preview = selected
    ? sampleReceipt({
        businessName: business?.name ?? "",
        address,
        cashier,
        register: registerName,
        currency: business?.currency ?? "USD",
        options: selected.options,
      })
    : null
  if (preview) Object.assign(preview, previewSamples[previewMethod])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-medium tracking-tight">Print templates</h1>
        <p className="text-sm text-muted-foreground">Receipt layout, and the invoice and order prefixes.</p>
      </div>
      {listReady ? (
        <>
        <Card>
          <CardHeader>
            <CardTitle>Document prefixes</CardTitle>
            <CardDescription>Used at the start of invoice and order numbers.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="invoice-prefix">Invoice prefix</FieldLabel>
                <Input id="invoice-prefix" value={invoicePrefix} disabled={!canManage} onValueChange={setInvoicePrefix} />
              </Field>
              <Field>
                <FieldLabel htmlFor="order-prefix">Order prefix</FieldLabel>
                <Input id="order-prefix" value={orderPrefix} disabled={!canManage} onValueChange={setOrderPrefix} />
              </Field>
            </div>
          </CardContent>
          <CardFooter>
            <Button type="button" disabled={savingPrefixes || !business || !canManage} onClick={() => void savePrefixes()}>
              {savingPrefixes ? "Saving…" : "Save prefixes"}
            </Button>
          </CardFooter>
        </Card>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_28rem]">
          <div className="rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.kind}
                    className={row.kind === kind ? "cursor-pointer bg-muted/60" : "cursor-pointer"}
                    onClick={() => setKind(row.kind)}
                  >
                    <TableCell>
                      <span className="inline-flex items-center gap-2">
                        {row.isDefault ? <span className="size-2 rounded-full bg-emerald-500" /> : null}
                        {row.name}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.paper}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {selected && preview ? (
            <aside className="sticky top-4 flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-xl border">
              <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
                <div>
                  <h2 className="font-medium">{selected.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {selected.paper}
                    {selected.isDefault ? " · Default" : ""}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="icon" aria-label="Close template" onClick={() => setKind(null)}>
                  <XIcon />
                </Button>
              </div>
              {selected.kind === "thermal" ? (
                <div className="flex shrink-0 flex-col gap-3 border-b px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-medium">Preview</h2>
                      <p className="text-sm text-muted-foreground">Updates as you change the switches.</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        void printReceiptNow(preview).catch((error) => {
                          toast.error(error instanceof Error ? error.message : "Couldn't reach the printer.")
                        })
                      }}
                    >
                      Test print
                    </Button>
                  </div>
                  <Select
                    value={previewMethod}
                    items={previewMethods}
                    onValueChange={(value) => {
                      if (value === "cash" || value === "card" || value === "bank_transfer" || value === "on_account") setPreviewMethod(value)
                    }}
                  >
                    <SelectTrigger className="w-full" aria-label="Preview payment method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="card">Card</SelectItem>
                      <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                      <SelectItem value="on_account">Credit</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="max-h-80 overflow-y-auto rounded-lg bg-neutral-200 py-4">
                    <ThermalReceipt receipt={preview} paperRef={paperRef} annotate />
                  </div>
                </div>
              ) : null}
              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
                <p className="text-sm text-muted-foreground">{selected.detail}</p>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="print-template-name">Name</Label>
                  <Input
                    id="print-template-name"
                    value={selected.name}
                    disabled={!canManage}
                    onValueChange={(value) => patchRow(selected.kind, { name: value })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <Label htmlFor="print-template-default">Default template</Label>
                    <p className="text-sm text-muted-foreground">Receipts use the 80mm template.</p>
                  </div>
                  <Switch id="print-template-default" checked={selected.isDefault} disabled />
                </div>
                {selected.kind === "thermal" ? (
                  <>
                    <OptionList
                      title="Header"
                      detail="What the top of the receipt shows."
                      rows={headerOptions}
                      options={selected.options}
                      disabled={!canManage}
                      onChange={patchOption}
                    />
                    <OptionList
                      title="Item columns"
                      detail="The lines on the receipt."
                      rows={columnOptions}
                      options={selected.options}
                      disabled={!canManage}
                      onChange={patchOption}
                    />
                    <OptionList
                      title="Totals"
                      detail="The amount due stays on every receipt."
                      rows={totalOptions}
                      options={selected.options}
                      disabled={!canManage}
                      onChange={(key, checked) => patchOption(key, checked)}
                    />
                    <section className="flex flex-col gap-2 border-t pt-4">
                      <Label htmlFor="print-footer">Footer</Label>
                      <Textarea
                        id="print-footer"
                        value={selected.options.footer}
                        disabled={!canManage}
                        maxLength={160}
                        onChange={(event) => patchOption("footer", event.target.value)}
                      />
                    </section>
                    <div className="flex flex-wrap gap-2 border-t pt-4">
                      <Button type="button" disabled={saving || !canManage} onClick={() => void save()}>
                        {saving ? "Saving…" : "Save"}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-wrap gap-2 border-t pt-4">
                    <Button type="button" disabled={saving || !canManage} onClick={() => void save()}>
                      {saving ? "Saving…" : "Save name"}
                    </Button>
                  </div>
                )}
              </div>
            </aside>
          ) : null}
        </div>
        </>
      ) : (
        <TableSkeleton columns={2} toolbar={false} />
      )}
    </div>
  )
}
