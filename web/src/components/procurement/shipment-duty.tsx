"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { RotateCcw } from "lucide-react"

import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TableSkeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/sonner"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { discountFactor, roundMoney, roundUnit } from "@/lib/flow/cost"
import { calculateDuty, dutyNumber, findTariff, tariffRate, type DutyTariff } from "@/lib/flow/duty"
import { loadDutyConfig } from "@/lib/flow/duty-load"
import { money, quantity } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type Header = {
  currency: string
  exchangeRate: string
  invoiceValue: string
  freight: string
  insurance: string
  customsReference: string
  clearanceDate: string
  country: string
  revenueFeeRate: string
}

type Line = {
  id: string
  name: string
  sku: string
  quantity: number
  unitCost: number
  hsCode: string
  customsOverride: string
  dutyRate: string
  agreement: string | null
}

type ShipmentInput = {
  id: string
  origin_currency: string
  origin_to_usd_rate: number
  usd_to_business_rate: number
  discount_percent: number
  origin_country: string | null
}

const amount = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const cellInput = "h-7 rounded-md px-1.5 text-xs md:text-xs tabular-nums"
const head = "h-auto px-2 py-2 text-[11px] leading-tight whitespace-normal align-bottom"
const num = "px-2 py-1.5 text-right text-xs tabular-nums text-muted-foreground"

async function loadDuty(supabase: FlowClient, businessId: string, shipment: ShipmentInput, freightInBusiness: number) {
  const [config, lineRes, dutyRes] = await Promise.all([
    loadDutyConfig(supabase, businessId),
    supabase
      .from("shipment_lines")
      .select("id, name, sku, quantity, catalog_cost, unit_cost")
      .eq("shipment_id", shipment.id)
      .order("position"),
    supabase.from("shipment_duties").select("*").eq("shipment_id", shipment.id).maybeSingle(),
  ])
  if (lineRes.error) throw new Error(lineRes.error.message)
  if (dutyRes.error) throw new Error(dutyRes.error.message)
  const saved = dutyRes.data
  const savedLines = saved
    ? await supabase.from("shipment_duty_lines").select("*").eq("duty_id", saved.id)
    : { data: [], error: null }
  if (savedLines.error) throw new Error(savedLines.error.message)
  const byLine = new Map((savedLines.data ?? []).map((line) => [line.shipment_line_id, line]))

  const shipmentRate = (Number(shipment.origin_to_usd_rate) || 1) * (Number(shipment.usd_to_business_rate) || 1)
  const factor = discountFactor(Number(shipment.discount_percent) || 0)
  const lines: Line[] = (lineRes.data ?? []).map((row) => {
    const stored = byLine.get(row.id)
    const catalog = Number(row.catalog_cost) || 0
    const unitCost = stored
      ? Number(stored.unit_cost)
      : roundUnit(catalog > 0 ? catalog * factor : (Number(row.unit_cost) || 0) / shipmentRate)
    return {
      id: row.id,
      name: row.name,
      sku: row.sku,
      quantity: Number(row.quantity),
      unitCost,
      hsCode: stored?.hs_code ?? "",
      customsOverride: stored?.customs_override == null ? "" : String(Number(stored.customs_override)),
      dutyRate: stored ? String(Number(stored.duty_rate)) : "0",
      agreement: stored?.preferential_agreement ?? null,
    }
  })

  const header: Header = saved
    ? {
        currency: saved.invoice_currency,
        exchangeRate: String(Number(saved.exchange_rate)),
        invoiceValue: String(Number(saved.invoice_value)),
        freight: String(Number(saved.freight)),
        insurance: String(Number(saved.insurance)),
        customsReference: saved.customs_reference ?? "",
        clearanceDate: saved.clearance_date ?? "",
        country: saved.country_of_origin ?? "",
        revenueFeeRate: String(Number(saved.revenue_fee_rate)),
      }
    : {
        currency: shipment.origin_currency || "USD",
        exchangeRate: String(shipmentRate),
        invoiceValue: String(roundMoney(lines.reduce((sum, line) => sum + roundMoney(line.quantity * line.unitCost), 0))),
        freight: String(roundMoney(freightInBusiness / shipmentRate)),
        insurance: "0",
        customsReference: "",
        clearanceDate: "",
        country: shipment.origin_country ?? "",
        revenueFeeRate: String(config.revenueFeeRate),
      }

  return { config, header, lines, status: saved?.status ?? "new" }
}

export function ShipmentDuty({
  business,
  businessKey,
  supabase,
  shipment,
  freight,
  costsEditable,
  canManage,
  onConfirmed,
  onReopened,
}: {
  business: BusinessRecord
  businessKey: string
  supabase: FlowClient
  shipment: ShipmentInput
  freight: number
  costsEditable: boolean
  canManage: boolean
  onConfirmed: (charges: number) => void
  onReopened: () => void
}) {
  const [header, setHeader] = useState<Header | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [tariffs, setTariffs] = useState<DutyTariff[]>([])
  const [defaultFee, setDefaultFee] = useState(1)
  const [status, setStatus] = useState("new")
  const [selected, setSelected] = useState<string[]>([])
  const [bulkRate, setBulkRate] = useState("")
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [initial] = useState(() => ({ shipment, freight }))

  useEffect(() => {
    let cancelled = false
    void loadDuty(supabase, business.id, initial.shipment, initial.freight)
      .then((data) => {
        if (cancelled) return
        setTariffs(data.config.tariffs)
        setDefaultFee(data.config.revenueFeeRate)
        setHeader(data.header)
        setLines(data.lines)
        setStatus(data.status)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setFailed(true)
        toast.error(error instanceof Error ? error.message : "Couldn't load the duty calculation.")
      })
    return () => {
      cancelled = true
    }
  }, [business.id, initial, supabase])

  const result = useMemo(() => {
    if (!header) return null
    return calculateDuty(
      {
        exchangeRate: dutyNumber(header.exchangeRate),
        invoiceValue: dutyNumber(header.invoiceValue),
        freight: dutyNumber(header.freight),
        insurance: dutyNumber(header.insurance),
        revenueFeeRate: dutyNumber(header.revenueFeeRate),
      },
      lines.map((line) => ({
        quantity: line.quantity,
        unitCost: line.unitCost,
        dutyRate: dutyNumber(line.dutyRate),
        customsOverride: line.customsOverride.trim() === "" ? null : dutyNumber(line.customsOverride),
      })),
    )
  }, [header, lines])

  if (failed) return <p className="text-sm text-muted-foreground">The duty calculation could not be loaded.</p>
  if (!header || !result) return <TableSkeleton />

  const locked = status === "confirmed"
  const currency = header.currency.trim().toUpperCase() || "USD"
  const { rows, totals } = result
  const set = (patch: Partial<Header>) => setHeader({ ...header, ...patch })
  const updateLine = (id: string, patch: Partial<Line>) =>
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)))

  function withTariff(line: Line, hsCode: string, country: string): Line {
    const tariff = findTariff(tariffs, hsCode)
    if (!tariff) return { ...line, hsCode, agreement: null }
    const match = tariffRate(tariff, country)
    return { ...line, hsCode, dutyRate: String(match.rate), agreement: match.agreement }
  }

  function changeCountry(country: string) {
    set({ country })
    setLines((current) =>
      current.map((line) => {
        const tariff = findTariff(tariffs, line.hsCode)
        if (!tariff) return line
        const before = tariffRate(tariff, header?.country ?? "")
        const after = tariffRate(tariff, country)
        return before.agreement === after.agreement ? line : withTariff(line, line.hsCode, country)
      }),
    )
  }

  function applyBulk() {
    if (selected.length === 0) {
      toast.error("Select at least one product.")
      return
    }
    const rate = Number(bulkRate)
    if (bulkRate.trim() === "" || !Number.isFinite(rate) || rate < 0) {
      toast.error("Enter a duty rate to apply.")
      return
    }
    setLines((current) => current.map((line) => (selected.includes(line.id) ? { ...line, dutyRate: String(rate), agreement: null } : line)))
    setSelected([])
    setBulkRate("")
  }

  function recalculate() {
    if (!header) return
    setLines((current) => current.map((line) => ({ ...withTariff(line, line.hsCode, header.country), customsOverride: "" })))
    if (canManage) set({ revenueFeeRate: String(defaultFee) })
    toast.success("Duty recalculated.")
  }

  async function save(confirm: boolean) {
    if (!header) return
    if (dutyNumber(header.exchangeRate) <= 0) {
      toast.error("Enter a customs exchange rate greater than zero.")
      return
    }
    setPending(true)
    try {
      const charges = await callRpc<number>(supabase, "save_shipment_duty", {
        p_shipment_id: shipment.id,
        p_confirm: confirm,
        p_duty: {
          invoice_currency: currency,
          exchange_rate: dutyNumber(header.exchangeRate),
          invoice_value: dutyNumber(header.invoiceValue),
          freight: dutyNumber(header.freight),
          insurance: dutyNumber(header.insurance),
          customs_reference: header.customsReference,
          clearance_date: header.clearanceDate,
          country_of_origin: header.country,
          revenue_fee_rate: dutyNumber(header.revenueFeeRate),
          lines: lines.map((line) => ({
            shipment_line_id: line.id,
            hs_code: line.hsCode,
            unit_cost: line.unitCost,
            customs_override: line.customsOverride.trim() === "" ? null : dutyNumber(line.customsOverride),
            duty_rate: dutyNumber(line.dutyRate),
            preferential_agreement: line.agreement,
          })),
        },
      })
      setStatus(confirm ? "confirmed" : "draft")
      if (confirm) {
        setSelected([])
        onConfirmed(Number(charges))
        toast.success("Duty calculation confirmed.")
      } else {
        toast.success("Duty draft saved.")
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the duty calculation.")
    } finally {
      setPending(false)
    }
  }

  async function reopen() {
    setPending(true)
    try {
      await callRpc(supabase, "reopen_shipment_duty", { p_shipment_id: shipment.id })
      setStatus("draft")
      onReopened()
      toast.success("Duty calculation reopened.")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't reopen the duty calculation.")
    } finally {
      setPending(false)
    }
  }

  const field = (key: keyof Header, label: string, type: "text" | "number" | "date" = "text", step = "0.01") => (
    <div className="flex min-w-0 flex-col justify-between gap-1">
      <Label htmlFor={`duty-${key}`} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input
        id={`duty-${key}`}
        type={type}
        min={type === "number" ? "0" : undefined}
        step={type === "number" ? step : undefined}
        className={type === "number" ? "tabular-nums" : undefined}
        value={header[key]}
        disabled={locked}
        onValueChange={(value) => (key === "country" ? changeCountry(value) : set({ [key]: value }))}
      />
    </div>
  )

  const allSelected = lines.length > 0 && selected.length === lines.length

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader className="border-b">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CardTitle>Shipment details</CardTitle>
              <StatusBadge capitalize={false} status={status === "confirmed" ? "approved" : "draft"} label={status === "confirmed" ? "Confirmed" : status === "draft" ? "Draft" : "Not saved"} />
            </div>
            <div className="text-right">
              <div className="text-xs text-muted-foreground">CIF value</div>
              <div className="font-medium tabular-nums">{money(totals.cif, "MVR")}</div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {field("currency", "Supplier invoice currency")}
          {field("exchangeRate", "Customs exchange rate to MVR", "number", "0.000001")}
          {field("invoiceValue", `Total invoice value (${currency})`, "number")}
          {field("freight", `Freight charges (${currency})`, "number")}
          {field("insurance", `Insurance charges (${currency})`, "number")}
          {field("customsReference", "Customs reference number")}
          {field("clearanceDate", "Customs clearance date", "date")}
          {field("country", "Country of origin")}
        </CardContent>
      </Card>

      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <Card className="min-w-0">
          <CardHeader className="border-b">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-1">
                <CardTitle>Product duty</CardTitle>
                <CardDescription className="text-xs">
                  Invoice amounts are in {currency}. Customs amounts are in MVR.{" "}
                  <Link className="underline-offset-4 hover:underline" href={`/app/${businessKey}/settings/duty`}>
                    Duty rates settings
                  </Link>
                </CardDescription>
              </div>
              {!locked ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label="Duty rate for selected products"
                    type="number"
                    min="0"
                    step="0.001"
                    placeholder="Rate %"
                    className="h-7 w-20 text-xs md:text-xs"
                    value={bulkRate}
                    onValueChange={setBulkRate}
                  />
                  <Button type="button" size="sm" variant="outline" disabled={selected.length === 0} onClick={applyBulk}>
                    Apply to selected{selected.length > 0 ? ` (${selected.length})` : ""}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={recalculate}>
                    <RotateCcw />
                    Recalculate duty
                  </Button>
                </div>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="px-0">
            <datalist id="duty-hs-codes">
              {tariffs.map((tariff) => (
                <option key={tariff.id} value={tariff.hs_code}>
                  {tariff.description}
                </option>
              ))}
            </datalist>
            <Table className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead className={`${head} w-8`}>
                    <Checkbox
                      aria-label="Select all products"
                      checked={allSelected}
                      disabled={locked}
                      onCheckedChange={(checked) => setSelected(checked === true ? lines.map((line) => line.id) : [])}
                    />
                  </TableHead>
                  <TableHead className={head}>Product</TableHead>
                  <TableHead className={head}>HS code</TableHead>
                  <TableHead className={`${head} text-right`}>Qty</TableHead>
                  <TableHead className={`${head} text-right`}>Unit cost ({currency})</TableHead>
                  <TableHead className={`${head} text-right`}>Invoice value ({currency})</TableHead>
                  <TableHead className={`${head} text-right`}>Allocated freight</TableHead>
                  <TableHead className={`${head} text-right`}>Allocated insurance</TableHead>
                  <TableHead className={`${head} text-right`}>CIF value</TableHead>
                  <TableHead className={`${head} text-right`}>Customs value</TableHead>
                  <TableHead className={`${head} text-right`}>Duty rate %</TableHead>
                  <TableHead className={`${head} text-right`}>Duty amount</TableHead>
                  <TableHead className={`${head} text-right`}>Revenue fee</TableHead>
                  <TableHead className={`${head} text-right`}>Total charges</TableHead>
                  <TableHead className={`${head} text-right`}>Landed unit cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((line, index) => {
                  const row = rows[index]
                  const overridden = line.customsOverride.trim() !== ""
                  return (
                    <TableRow key={line.id}>
                      <TableCell className="px-2 py-1.5">
                        <Checkbox
                          aria-label={`Select ${line.name}`}
                          checked={selected.includes(line.id)}
                          disabled={locked}
                          onCheckedChange={(checked) =>
                            setSelected((current) => (checked === true ? [...current, line.id] : current.filter((id) => id !== line.id)))
                          }
                        />
                      </TableCell>
                      <TableCell className="max-w-44 min-w-36 px-2 py-1.5 whitespace-normal">
                        <div className="font-medium">{line.name}</div>
                        <div className="text-[11px] text-muted-foreground">{line.sku}</div>
                      </TableCell>
                      <TableCell className="px-1 py-1.5">
                        <Input
                          aria-label={`HS code for ${line.name}`}
                          list="duty-hs-codes"
                          className={`${cellInput} w-24`}
                          value={line.hsCode}
                          disabled={locked}
                          onValueChange={(value) =>
                            setLines((current) => current.map((item) => (item.id === line.id ? withTariff(item, value, header.country) : item)))
                          }
                        />
                      </TableCell>
                      <TableCell className={num}>{quantity(line.quantity)}</TableCell>
                      <TableCell className={num}>{amount.format(line.unitCost)}</TableCell>
                      <TableCell className={num}>{amount.format(row.invoice)}</TableCell>
                      <TableCell className={num}>{amount.format(row.freight)}</TableCell>
                      <TableCell className={num}>{amount.format(row.insurance)}</TableCell>
                      <TableCell className={num}>{amount.format(row.cif)}</TableCell>
                      <TableCell className="px-1 py-1.5">
                        <div className="flex items-center gap-0.5">
                          <Input
                            aria-label={`Customs value for ${line.name}`}
                            type="number"
                            min="0"
                            step="0.01"
                            className={`${cellInput} w-24 text-right placeholder:text-foreground`}
                            placeholder={row.cif.toFixed(2)}
                            value={line.customsOverride}
                            disabled={locked}
                            onValueChange={(value) => updateLine(line.id, { customsOverride: value })}
                          />
                          {overridden && !locked ? (
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              aria-label={`Reset customs value for ${line.name}`}
                              onClick={() => updateLine(line.id, { customsOverride: "" })}
                            >
                              <RotateCcw />
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="px-1 py-1.5">
                        <Input
                          aria-label={`Duty rate for ${line.name}`}
                          type="number"
                          min="0"
                          step="0.001"
                          className={`${cellInput} w-16 text-right`}
                          value={line.dutyRate}
                          disabled={locked}
                          onValueChange={(value) => updateLine(line.id, { dutyRate: value, agreement: null })}
                        />
                        {line.agreement ? (
                          <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[10px]" title={line.agreement}>
                            Preferential
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className={num}>{amount.format(row.duty)}</TableCell>
                      <TableCell className={num}>{amount.format(row.fee)}</TableCell>
                      <TableCell className={`${num} font-medium text-foreground`}>{amount.format(row.charges)}</TableCell>
                      <TableCell className={`${num} font-medium text-foreground`}>{amount.format(row.landedUnit)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={5} className="px-2 py-2">Total</TableCell>
                  <TableCell className={`${num} text-foreground`}>{amount.format(result.lineSum)}</TableCell>
                  <TableCell className={`${num} text-foreground`}>{amount.format(totals.freight)}</TableCell>
                  <TableCell className={`${num} text-foreground`}>{amount.format(totals.insurance)}</TableCell>
                  <TableCell className={`${num} text-foreground`}>{amount.format(totals.cif)}</TableCell>
                  <TableCell className={`${num} text-foreground`}>{amount.format(totals.customs)}</TableCell>
                  <TableCell />
                  <TableCell className={`${num} text-foreground`}>{amount.format(totals.duty)}</TableCell>
                  <TableCell className={`${num} text-foreground`}>{amount.format(totals.fee)}</TableCell>
                  <TableCell className={`${num} text-foreground`}>{amount.format(totals.charges)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </CardContent>
          {Math.abs(result.lineSum - dutyNumber(header.invoiceValue)) >= 0.01 ? (
            <CardFooter className="text-xs text-muted-foreground">
              The total invoice value differs from the product lines, so each product&apos;s CIF uses its share of the total invoice value.
            </CardFooter>
          ) : null}
        </Card>

        <Card className="xl:sticky xl:top-0">
          <CardHeader className="border-b">
            <CardTitle>Duty summary</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-xs">
            <div className="grid gap-1 border-b pb-3">
              <Label htmlFor="duty-revenue-fee" className="text-xs text-muted-foreground">
                Revenue fee rate %
              </Label>
              <Input
                id="duty-revenue-fee"
                type="number"
                min="0"
                max="100"
                step="0.001"
                className="tabular-nums"
                value={header.revenueFeeRate}
                disabled={locked || !canManage}
                onValueChange={(value) => set({ revenueFeeRate: value })}
              />
              {dutyNumber(header.revenueFeeRate) !== defaultFee ? (
                <p className="text-[11px] text-muted-foreground">Overrides the {defaultFee}% default.</p>
              ) : null}
            </div>
            {(
              [
                ["Total invoice value", totals.invoice],
                ["Total freight", totals.freight],
                ["Total insurance", totals.insurance],
                ["Total CIF value", totals.cif],
                ["Total customs value", totals.customs],
                ["Total import duty", totals.duty],
                ["Total revenue fees", totals.fee],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <span className="text-muted-foreground">{label}</span>
                <span className="tabular-nums">{money(value, "MVR")}</span>
              </div>
            ))}
            <div className="flex justify-between gap-3 border-t pt-2 font-medium">
              <span>Total customs charges</span>
              <span className="tabular-nums">{money(totals.charges, "MVR")}</span>
            </div>
            <div className="flex justify-between gap-3 font-medium">
              <span>Total landed cost</span>
              <span className="tabular-nums">{money(totals.landed, "MVR")}</span>
            </div>
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-2">
            {locked ? (
              <>
                <p className="text-xs text-muted-foreground">Confirmed and applied to the Clearance Duty charge.</p>
                {canManage && costsEditable ? (
                  <Button type="button" variant="outline" disabled={pending} onClick={() => void reopen()}>
                    Reopen calculation
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <Button type="button" disabled={pending || !costsEditable || lines.length === 0} onClick={() => void save(true)}>
                  Confirm duty calculation
                </Button>
                <Button type="button" variant="outline" disabled={pending || lines.length === 0} onClick={() => void save(false)}>
                  Save as draft
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  {costsEditable
                    ? "Confirming sets the Clearance Duty charge to the total customs charges."
                    : "Duty can only be confirmed while the shipment costs are editable."}
                </p>
              </>
            )}
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
