"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"

import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { toast } from "@/components/ui/sonner"
import { TableCell, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { useCanManage } from "@/lib/access"
import { quantity } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { parseImeis } from "@/lib/imei"
import { stockLocations } from "@/lib/locations"

export type ShipmentHold = {
  id: string
  product_id: string
  shipment_line_id: string
  location_id: string
  quantity: number
  status: string
  updated_at: string
}

export type ShipmentUnit = {
  id: string
  hold_id: string
  product_id: string
  location_id: string | null
  imei: string | null
  status: string
}

type Transfer = { id: string; number: string; to_location_id: string; status: string }
type StoreLocation = { id: string; name: string; kind: string; parent_store_id: string | null; is_active: boolean }

export type ShipmentImeiData = {
  holds: ShipmentHold[]
  units: ShipmentUnit[]
  locations: StoreLocation[]
  transfers: Transfer[]
  reserved: string[]
}

export const emptyShipmentImeis: ShipmentImeiData = { holds: [], units: [], locations: [], transfers: [], reserved: [] }

export async function loadShipmentImeis(supabase: FlowClient, businessId: string, shipmentId: string): Promise<ShipmentImeiData> {
  const holdRes = await supabase
    .from("stock_holds")
    .select("id, product_id, shipment_line_id, location_id, quantity, status, updated_at")
    .eq("business_id", businessId)
    .eq("shipment_id", shipmentId)
    .order("created_at")
    .order("id")
  if (holdRes.error) throw new Error(holdRes.error.message)
  const holds = (holdRes.data ?? []).map((hold) => ({ ...hold, quantity: Number(hold.quantity) }))
  if (holds.length === 0) return emptyShipmentImeis

  const holdIds = holds.map((hold) => hold.id)
  const units: ShipmentUnit[] = []
  const page = 1000
  for (let from = 0; ; from += page) {
    const unitRes = await supabase
      .from("product_imeis")
      .select("id, hold_id, product_id, location_id, imei, status")
      .eq("business_id", businessId)
      .in("hold_id", holdIds)
      .order("created_at")
      .order("id")
      .range(from, from + page - 1)
    if (unitRes.error) throw new Error(unitRes.error.message)
    const rows = unitRes.data ?? []
    for (const row of rows) {
      if (row.hold_id) units.push({ ...row, hold_id: row.hold_id })
    }
    if (rows.length < page) break
  }
  if (!holds.some((hold) => hold.status === "received")) return { ...emptyShipmentImeis, holds, units }

  const [locationRes, transferRes, openRes] = await Promise.all([
    supabase.from("locations").select("id, name, kind, parent_store_id, is_active").eq("business_id", businessId).order("name"),
    supabase
      .from("stock_transfers")
      .select("id, number, to_location_id, status")
      .eq("business_id", businessId)
      .eq("shipment_id", shipmentId)
      .order("requested_at", { ascending: false }),
    supabase
      .from("stock_transfer_lines")
      .select("imeis, requested_qty, received_qty, stock_transfers!inner(status)")
      .eq("business_id", businessId)
      .in("stock_transfers.status", ["requested", "partly_received"]),
  ])
  const error = locationRes.error || transferRes.error || openRes.error
  if (error) throw new Error(error.message)
  return {
    holds,
    units,
    locations: locationRes.data ?? [],
    transfers: transferRes.data ?? [],
    reserved: (openRes.data ?? [])
      .filter((line) => Number(line.received_qty) < Number(line.requested_qty))
      .flatMap((line) => line.imeis ?? []),
  }
}

type Line = { id: string; product_id: string; name: string; sku: string }

export type LineImeis = { holds: ShipmentHold[]; units: ShipmentUnit[]; assigned: number; open: boolean }

export function imeisByLine(data: ShipmentImeiData) {
  const lineOfHold = new Map(data.holds.map((hold) => [hold.id, hold.shipment_line_id]))
  const map = new Map<string, LineImeis>()
  for (const hold of data.holds) {
    const entry = map.get(hold.shipment_line_id) ?? { holds: [], units: [], assigned: 0, open: false }
    entry.holds.push(hold)
    if (hold.status !== "received") entry.open = true
    map.set(hold.shipment_line_id, entry)
  }
  for (const unit of data.units) {
    const entry = map.get(lineOfHold.get(unit.hold_id) ?? "")
    if (!entry) continue
    entry.units.push(unit)
    if (unit.imei) entry.assigned += 1
  }
  return map
}

export function imeiProgress(data: ShipmentImeiData) {
  const openIds = new Set(data.holds.filter((hold) => hold.status !== "received").map((hold) => hold.id))
  const waiting = data.units.filter((unit) => openIds.has(unit.hold_id))
  return { open: openIds.size > 0, assigned: waiting.filter((unit) => unit.imei).length, total: waiting.length }
}

function useImeiAction(onChanged: () => Promise<void>) {
  const [pending, setPending] = useState(false)
  async function run(action: () => Promise<void>, success: string) {
    setPending(true)
    try {
      await action()
      toast.success(success)
      await onChanged()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the IMEI numbers.")
    } finally {
      setPending(false)
    }
  }
  return { pending, run }
}

function openUnits(line: LineImeis) {
  const openIds = new Set(line.holds.filter((hold) => hold.status !== "received").map((hold) => hold.id))
  return line.units.filter((unit) => openIds.has(unit.hold_id))
}

export function LineImeiRows({
  supabase,
  line,
  productName,
  columns,
  onChanged,
}: {
  supabase: FlowClient
  line: LineImeis
  productName: string
  columns: number
  onChanged: () => Promise<void>
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const [adding, setAdding] = useState(false)
  const [addDraft, setAddDraft] = useState("")
  const [addFailed, setAddFailed] = useState(false)
  const saving = useRef(new Map<string, string>())
  const queue = useRef(Promise.resolve())
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const addInput = useRef<HTMLInputElement>(null)
  const editable = new Set(openUnits(line).map((unit) => unit.id))
  const missing = openUnits(line).filter((unit) => !unit.imei)
  const nextUnit = missing[0]
  const nextUnitId = nextUnit?.id
  const visibleUnits = line.open ? line.units.filter((unit) => Boolean(unit.imei)) : line.units
  const nextIndex = nextUnit ? line.units.findIndex((unit) => unit.id === nextUnit.id) : -1

  useEffect(() => {
    if (adding && nextUnitId) addInput.current?.focus()
  }, [adding, nextUnitId])

  function clearDraft(id: string) {
    setDrafts((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
    setFailed((current) => (current[id] ? { ...current, [id]: false } : current))
  }

  function save(unit: ShipmentUnit, draft = drafts[unit.id], fromAdd = false) {
    if (draft === undefined) return
    const imei = parseImeis(draft)[0] ?? ""
    const saved = saving.current.get(unit.id) ?? unit.imei ?? ""
    if (imei === saved) {
      if (!saving.current.has(unit.id)) {
        if (fromAdd) {
          setAddDraft("")
          setAddFailed(false)
        } else {
          clearDraft(unit.id)
        }
      }
      return
    }
    if (!imei) {
      if (saved) toast.error("Enter an IMEI number.")
      if (fromAdd) {
        setAddDraft("")
        setAddFailed(false)
      } else {
        clearDraft(unit.id)
      }
      return
    }
    saving.current.set(unit.id, imei)
    if (fromAdd) setAddFailed(false)
    else setFailed((current) => (current[unit.id] ? { ...current, [unit.id]: false } : current))
    queue.current = queue.current.then(async () => {
      try {
        await callRpc(supabase, "assign_hold_imei", { p_unit_id: unit.id, p_imei: imei })
        await onChanged()
        if (saving.current.get(unit.id) === imei) {
          if (fromAdd) {
            setAddDraft((current) => ((parseImeis(current)[0] ?? "") !== imei ? current : ""))
          } else {
            setDrafts((current) => {
              if ((parseImeis(current[unit.id] ?? "")[0] ?? "") !== imei) return current
              const next = { ...current }
              delete next[unit.id]
              return next
            })
          }
        }
      } catch (error) {
        if (fromAdd) setAddFailed(true)
        else setFailed((current) => ({ ...current, [unit.id]: true }))
        toast.error(error instanceof Error ? error.message : "Could not save the IMEI number.")
      } finally {
        if (saving.current.get(unit.id) === imei) saving.current.delete(unit.id)
      }
    })
  }

  return (
    <>
      {visibleUnits.map((unit) => {
        const index = line.units.findIndex((row) => row.id === unit.id)
        return (
          <TableRow key={unit.id} className="bg-muted/30 hover:bg-muted/40">
            <TableCell className="w-px px-1" />
            <TableCell className="pl-5 text-muted-foreground max-sm:pl-2">Unit {index + 1}</TableCell>
            <TableCell className="max-sm:px-1">
              {editable.has(unit.id) ? (
                <Input
                  ref={(node) => {
                    if (node) inputs.current.set(unit.id, node)
                    else inputs.current.delete(unit.id)
                  }}
                  aria-label={`IMEI for ${productName} unit ${index + 1}`}
                  aria-invalid={failed[unit.id] || undefined}
                  inputMode="numeric"
                  className="h-7 w-44 tabular-nums max-sm:w-40 max-sm:px-2 max-sm:text-sm"
                  placeholder="Scan or type IMEI"
                  value={drafts[unit.id] ?? unit.imei ?? ""}
                  onValueChange={(value) => setDrafts((current) => ({ ...current, [unit.id]: value }))}
                  onBlur={() => save(unit)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault()
                      clearDraft(unit.id)
                      return
                    }
                    if (event.key !== "Enter") return
                    event.preventDefault()
                    save(unit)
                    const following = visibleUnits.find((row, rowIndex) => rowIndex > visibleUnits.indexOf(unit) && editable.has(row.id))
                    if (following) inputs.current.get(following.id)?.focus()
                    else if (adding) addInput.current?.focus()
                  }}
                />
              ) : (
                <span className="tabular-nums">{unit.imei ?? "—"}</span>
              )}
            </TableCell>
            <TableCell colSpan={columns - 3} />
          </TableRow>
        )
      })}
      {line.open && nextUnit && adding ? (
        <TableRow className="bg-muted/30 hover:bg-muted/40">
          <TableCell className="w-px px-1" />
          <TableCell className="pl-5 text-muted-foreground max-sm:pl-2">Unit {nextIndex + 1}</TableCell>
          <TableCell className="max-sm:px-1">
            <Input
              ref={addInput}
              aria-label={`IMEI for ${productName} unit ${nextIndex + 1}`}
              aria-invalid={addFailed || undefined}
              inputMode="numeric"
              className="h-7 w-44 tabular-nums max-sm:w-40 max-sm:px-2 max-sm:text-sm"
              placeholder="Scan or type IMEI"
              value={addDraft}
              onValueChange={setAddDraft}
              onBlur={() => save(nextUnit, addDraft, true)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault()
                  setAddDraft("")
                  setAddFailed(false)
                  return
                }
                if (event.key !== "Enter") return
                event.preventDefault()
                save(nextUnit, addDraft, true)
              }}
            />
          </TableCell>
          <TableCell colSpan={columns - 3} />
        </TableRow>
      ) : null}
      {line.open && nextUnit && !adding ? (
        <TableRow className="bg-muted/30 hover:bg-muted/40">
          <TableCell className="w-px px-1" />
          <TableCell className="pl-5 max-sm:pl-2" colSpan={columns - 1}>
            <Button type="button" size="sm" variant="outline" aria-label={`Add IMEI for ${productName}`} onClick={() => setAdding(true)}>
              Add
            </Button>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  )
}

export function PasteImeis({
  supabase,
  line,
  productName,
  onChanged,
}: {
  supabase: FlowClient
  line: LineImeis
  productName: string
  onChanged: () => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [paste, setPaste] = useState("")
  const { pending, run } = useImeiAction(onChanged)
  const missing = openUnits(line).filter((unit) => !unit.imei)
  const next = missing[0]
  if (!next) return null
  const id = `paste-imeis-${next.hold_id}`

  function assign() {
    const imeis = parseImeis(paste)
    if (imeis.length === 0) {
      toast.error("Paste or scan at least one IMEI.")
      return
    }
    void run(async () => {
      await callRpc(supabase, "assign_hold_imeis", { p_hold_id: next.hold_id, p_imeis: imeis })
      setPaste("")
      setOpen(false)
    }, "IMEI numbers assigned.")
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" size="sm" variant="outline" aria-label={`Paste IMEIs for ${productName}`} />}>
        Paste IMEIs
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <PopoverHeader>
          <PopoverTitle>Paste IMEIs</PopoverTitle>
          <PopoverDescription>
            {missing.length} {missing.length === 1 ? "unit still needs" : "units still need"} an IMEI.
          </PopoverDescription>
        </PopoverHeader>
        <Label htmlFor={id} className="sr-only">
          IMEI numbers
        </Label>
        <Textarea id={id} value={paste} onChange={(event) => setPaste(event.target.value)} placeholder="One IMEI per line" className="min-h-28" />
        <Button type="button" disabled={pending} onClick={assign}>
          Assign IMEI numbers
        </Button>
      </PopoverContent>
    </Popover>
  )
}

export function ShipmentImeiFooter({
  business,
  businessKey,
  supabase,
  shipmentId,
  locationId,
  locationName,
  lines,
  data,
  onChanged,
  onOpenCosts,
}: {
  business: BusinessRecord
  businessKey: string
  supabase: FlowClient
  shipmentId: string
  locationId: string | null
  locationName: string
  lines: Line[]
  data: ShipmentImeiData
  onChanged: () => Promise<void>
  onOpenCosts?: () => void
}) {
  const canManage = useCanManage(supabase, business.id)
  const { pending, run } = useImeiAction(onChanged)
  const progress = imeiProgress(data)
  const ready = progress.open && progress.assigned === progress.total
  const destination = locationName || "inventory"
  const received = data.holds.some((hold) => hold.status === "received")

  if (data.holds.length === 0) {
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
        <p className="text-sm text-muted-foreground">
          IMEI assignment opens here after you confirm actuals. Phones enter inventory once every unit has an IMEI.
        </p>
        {onOpenCosts ? (
          <Button type="button" variant="outline" onClick={onOpenCosts}>
            Open shipment costs
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <div className="mt-4 grid gap-6">
      {progress.open ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={pending || !ready}
            onClick={() =>
              void run(
                () => callRpc(supabase, "receive_shipment_imeis", { p_shipment_id: shipmentId }),
                `Phones added to ${destination}.`,
              )
            }
          >
            Add to inventory
          </Button>
          <p className="text-sm text-muted-foreground">
            {ready
              ? `Every unit has an IMEI. These phones will go into ${destination}.`
              : `${progress.total - progress.assigned} IMEI numbers still needed before ${destination} receives these phones.`}
          </p>
        </div>
      ) : null}
      {received && locationId ? (
        <Distribution
          businessKey={businessKey}
          supabase={supabase}
          shipmentId={shipmentId}
          locationId={locationId}
          locationName={destination}
          lines={lines}
          data={data}
          canManage={canManage}
          onChanged={onChanged}
        />
      ) : null}
    </div>
  )
}

function Distribution({
  businessKey,
  supabase,
  shipmentId,
  locationId,
  locationName,
  lines,
  data,
  canManage,
  onChanged,
}: {
  businessKey: string
  supabase: FlowClient
  shipmentId: string
  locationId: string
  locationName: string
  lines: Line[]
  data: ShipmentImeiData
  canManage: boolean
  onChanged: () => Promise<void>
}) {
  const [allocation, setAllocation] = useState<Record<string, string>>({})
  const [scans, setScans] = useState<Record<string, string>>({})
  const [scanFailed, setScanFailed] = useState<Record<string, boolean>>({})
  const [pending, setPending] = useState(false)
  const { units, transfers, locations } = data
  const names = useMemo(() => Object.fromEntries(locations.map((location) => [location.id, location.name])), [locations])
  const stores = useMemo(
    () => stockLocations(locations.filter((location) => location.is_active)).filter((location) => location.id !== locationId),
    [locationId, locations],
  )
  const reserved = useMemo(() => new Set(data.reserved), [data.reserved])
  const shipmentImeis = useMemo(() => {
    const map = new Map<string, { productId: string; available: boolean }>()
    for (const unit of units) {
      if (!unit.imei) continue
      map.set(unit.imei, {
        productId: unit.product_id,
        available: unit.status === "in_stock" && unit.location_id === locationId && !reserved.has(unit.imei),
      })
    }
    return map
  }, [locationId, reserved, units])

  const products = useMemo(() => {
    const byProduct = new Map<string, { id: string; name: string; sku: string; imeis: string[] }>()
    for (const unit of units) {
      if (unit.status !== "in_stock" || unit.location_id !== locationId || !unit.imei || reserved.has(unit.imei)) continue
      let product = byProduct.get(unit.product_id)
      if (!product) {
        const line = lines.find((row) => row.product_id === unit.product_id)
        product = { id: unit.product_id, name: line?.name ?? "Product", sku: line?.sku ?? "", imeis: [] }
        byProduct.set(unit.product_id, product)
      }
      product.imeis.push(unit.imei)
    }
    return [...byProduct.values()]
  }, [lines, locationId, reserved, units])

  const available = useMemo(() => new Set(products.flatMap((product) => product.imeis)), [products])
  const chosen = Object.entries(allocation).filter(([imei]) => available.has(imei))

  function scanImei(productId: string, storeId: string, raw: string) {
    const key = `${productId}:${storeId}`
    const imei = parseImeis(raw)[0] ?? ""
    const reject = (message: string) => {
      toast.error(message)
      setScanFailed((current) => ({ ...current, [key]: true }))
    }
    if (!/^\d{15}$/.test(imei)) {
      reject("IMEI must be 15 digits.")
      return
    }
    if (reserved.has(imei)) {
      reject(`IMEI ${imei} is already on an open transfer.`)
      return
    }
    const known = shipmentImeis.get(imei)
    if (!known || known.productId !== productId || !known.available) {
      reject(`IMEI ${imei} is not available from this shipment.`)
      return
    }
    const owner = allocation[imei]
    if (owner === storeId) {
      reject(`IMEI ${imei} is already scanned for this store.`)
      return
    }
    if (owner) {
      reject(`IMEI ${imei} is already scanned for ${names[owner] ?? "another store"}.`)
      return
    }
    setAllocation((current) => ({ ...current, [imei]: storeId }))
    setScans((current) => ({ ...current, [key]: "" }))
    setScanFailed((current) => ({ ...current, [key]: false }))
  }

  function removeImei(imei: string) {
    setAllocation((current) => {
      const next = { ...current }
      delete next[imei]
      return next
    })
  }

  async function submit() {
    const byStore = new Map<string, string[]>()
    for (const [imei, storeId] of chosen) {
      byStore.set(storeId, [...(byStore.get(storeId) ?? []), imei])
    }
    if (byStore.size === 0) {
      toast.error("Scan at least one IMEI to send to a store.")
      return
    }
    setPending(true)
    try {
      const count = await callRpc<number>(supabase, "distribute_shipment_stock", {
        p_shipment_id: shipmentId,
        p_allocations: [...byStore].map(([to_location_id, imeis]) => ({ to_location_id, imeis })),
      })
      toast.success(count === 1 ? "1 transfer requested." : `${count} transfers requested.`)
      setAllocation({})
      setScans({})
      setScanFailed({})
      await onChanged()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not request the transfers.")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="grid gap-4 border-t pt-4">
      <div className="grid gap-1">
        <p className="font-medium">Distribute to stores</p>
        <p className="text-sm text-muted-foreground">These phones are in {locationName}. Send them to other stores as transfer requests.</p>
      </div>
      {stores.length === 0 ? (
        <p className="text-sm text-muted-foreground">There are no other store inventories to send these phones to.</p>
      ) : products.length === 0 ? (
        <p className="text-sm text-muted-foreground">No phones from this shipment are waiting in {locationName} to be sent to stores.</p>
      ) : (
        <>
          {products.map((product) => {
            const staying = product.imeis.filter((imei) => !allocation[imei]).length
            return (
              <div key={product.id} className="grid gap-3 rounded-xl border p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <div>
                    <div className="font-medium">{product.name}</div>
                    <div className="text-muted-foreground">{product.sku}</div>
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    {quantity(product.imeis.length)} available · {quantity(staying)} staying in {locationName}
                  </div>
                </div>
                <div className="grid gap-2">
                  {stores.map((store) => {
                    const key = `${product.id}:${store.id}`
                    const scanned = product.imeis.filter((imei) => allocation[imei] === store.id)
                    return (
                      <div key={store.id} className="grid gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Label htmlFor={`dist-${key}`} className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                            {store.name}
                          </Label>
                          <span className="text-sm text-muted-foreground tabular-nums">
                            {quantity(scanned.length)} scanned
                          </span>
                          <Input
                            id={`dist-${key}`}
                            aria-label={`Scan IMEI for ${product.name} to ${store.name}`}
                            aria-invalid={scanFailed[key] || undefined}
                            inputMode="numeric"
                            className="w-44 tabular-nums"
                            placeholder="Scan or type IMEI"
                            value={scans[key] ?? ""}
                            onValueChange={(value) => {
                              setScans((current) => ({ ...current, [key]: value }))
                              setScanFailed((current) => (current[key] ? { ...current, [key]: false } : current))
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter") return
                              event.preventDefault()
                              scanImei(product.id, store.id, event.currentTarget.value)
                            }}
                          />
                        </div>
                        {scanned.length > 0 ? (
                          <div className="grid gap-1 rounded-lg bg-muted/40 p-2">
                            {scanned.map((imei) => (
                              <div key={imei} className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-sm">
                                <span className="tabular-nums">{imei}</span>
                                <Button type="button" size="xs" variant="ghost" aria-label={`Remove IMEI ${imei} from ${store.name}`} onClick={() => removeImei(imei)}>
                                  Remove
                                </Button>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={pending || !canManage || chosen.length === 0} onClick={() => void submit()}>
              Request transfers
            </Button>
            <p className="text-sm text-muted-foreground">Each store gets one transfer request and receives it in Transfers.</p>
          </div>
        </>
      )}
      {transfers.length > 0 ? (
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2 text-sm">
            <p className="font-medium">Transfers from this shipment</p>
            <Link className="underline-offset-4 hover:underline" href={`/app/${businessKey}/inventory/transfers`}>
              Open Transfers
            </Link>
          </div>
          {transfers.map((transfer) => (
            <div key={transfer.id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
              <span>
                {transfer.number} · {names[transfer.to_location_id] ?? "Store"}
              </span>
              <StatusBadge status={transfer.status} />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
