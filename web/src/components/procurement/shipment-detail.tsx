"use client"

import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { useRouter } from "next/navigation"
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { FlowFrame } from "@/components/flow/flow-frame"
import { chargesToDrafts, type ChargeDraft } from "@/components/procurement/charge-drafts"
import { FieldCard, FieldGrid, ValueCard } from "@/components/procurement/form-row"
import { ShipmentDuty } from "@/components/procurement/shipment-duty"
import {
  emptyShipmentImeis,
  imeiProgress,
  imeisByLine,
  LineImeiRows,
  loadShipmentImeis,
  PasteImeis,
  ShipmentImeiFooter,
  type ShipmentImeiData,
} from "@/components/procurement/shipment-imei"
import { StatusBadge } from "@/components/status-badge"
import { UnsavedChangesDialog, useUnsavedChanges } from "@/components/unsaved-changes"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/sonner"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Timeline,
  TimelineContent,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
  TimelineTitle,
} from "@/components/reui/timeline"
import { useCanManage } from "@/lib/access"
import { autoBatchReference } from "@/lib/flow/codes"
import { margin, suggestedPackages } from "@/lib/flow/cost"
import { loadConfirmedDuty, type ConfirmedDuty } from "@/lib/flow/duty-load"
import { money, quantity } from "@/lib/flow/format"
import {
  advanceLabel,
  chargeGroups,
  groupLabel,
  lifecycleMilestones,
  nextStage,
  stageIndex,
  stageLabel,
} from "@/lib/flow/procurement"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { capabilitiesFor } from "@/lib/retail-category"
import { formatInZone } from "@/lib/zoned-time"

type Shipment = {
  id: string
  reference: string | null
  name: string | null
  status: string
  stage: string
  carrier: string | null
  tracking_number: string | null
  location_id: string | null
  supplier_id: string | null
  origin_country: string | null
  expected_on: string | null
  merchandise_total: number
  charge_total: number
  landing_total: number
  allocation_method: string
  discount_percent: number
  origin_currency: string
  origin_to_usd_rate: number
  usd_to_business_rate: number
  freight_per_kg: number
  declared_value: number
  chargeable_weight_kg: number | null
  package_count_actual: number | null
  actuals_locked: boolean
}

type Line = {
  id: string
  product_id: string
  sku: string
  name: string
  quantity: number
  unit_cost: number
  sell_price: number
  quantity_received: number
  allocated_charge: number
  unit_landing_cost: number
  line_landing_total: number
  unit_weight_grams: number
  batch_reference: string | null
  expires_on: string | null
  position: number
}

type EventRow = { id: string; status: string; stage: string | null; note: string | null; occurred_at: string }

const phases = [
  {
    title: "Supplier Phase",
    note: "Supplier planning to dispatch",
    duration: "Processing Duration",
    from: "order_placed",
    to: "at_forwarder",
    rows: [
      { label: "Date Order Placed", stage: "order_placed" },
      { label: "Date Confirmed", stage: "" },
      { label: "Date Shipped", stage: "" },
    ],
  },
  {
    title: "Forwarder Phase (Dubai)",
    note: "Forwarder warehouse handling",
    duration: "Warehouse Hold Duration",
    from: "at_forwarder",
    to: "handed_to_freight",
    rows: [
      { label: "Date Received", stage: "at_forwarder" },
      { label: "Date Forwarded", stage: "handed_to_freight" },
    ],
  },
  {
    title: "Freight Phase",
    note: "Air cargo movement",
    duration: "Transit Duration",
    from: "handed_to_freight",
    to: "arrived",
    rows: [
      { label: "Date Departed", stage: "handed_to_freight" },
      { label: "Date Arrived (Male)", stage: "arrived" },
    ],
  },
  {
    title: "Customs Phase",
    note: "Customs and clearing",
    duration: "Customs Duration",
    from: "customs",
    to: "cleared",
    rows: [
      { label: "Date Processing Started", stage: "customs" },
      { label: "Date Cleared", stage: "cleared" },
    ],
  },
  {
    title: "Final Delivery",
    note: "JUICIFY intake",
    duration: "Total End-to-End Duration",
    from: "order_placed",
    to: "stock_added",
    rows: [
      { label: "Date Received by JUICIFY", stage: "received" },
      { label: "Date Stock Added to Inventory", stage: "stock_added" },
    ],
  },
] as const

function chargeLabel(description: string) {
  const labels: Record<string, string> = {
    "Air cargo, delivery order, or bill of lading": "Air Cargo / D.O / B.L Charges",
    Handling: "Shipping Company Handling",
    "Clearance documentation": "Clearance Documentation",
    "Form filling": "Clearance Form Filling",
    "Clearance handling": "Clearance Handling",
  }
  return labels[description] ?? description
}

function figureStatus(source: string) {
  return source === "actual" ? "Actual" : "Projected"
}

function figureBadge(status: string, missing: boolean) {
  return <StatusBadge status={status} variant={missing ? "destructive" : undefined} />
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}

function projectionHint(assumed: string, currency: string, count: number, status: string) {
  if (status === "Actual") return "Source: Entered on this shipment"
  const amount = money(Number(assumed) || 0, currency)
  if (count > 0) {
    const sample = count === 1 ? "the last shipment" : `the last ${count} shipments`
    return `Source: Projected from ${sample} (${amount})`
  }
  return `Source: Projected default (${amount})`
}

function packageStatus(value: string) {
  if (value.trim() === "" || Number.isNaN(Number(value)) || Number(value) < 0) return "Pending"
  return "Actual"
}


export function ShipmentDetail({
  businessKey,
  shipmentId,
}: {
  businessKey: string
  shipmentId: string
}) {
  return (
    <FlowFrame
      businessKey={businessKey}
      title="Procurement"
      description="A shipment moves from the supplier through the forwarder, freight, customs, and final delivery before stock is added to inventory."
    >
      {({ business, supabase }) => (
        <Detail business={business} businessKey={businessKey} shipmentId={shipmentId} supabase={supabase} />
      )}
    </FlowFrame>
  )
}

function Detail({
  business,
  businessKey,
  shipmentId,
  supabase,
}: {
  business: BusinessRecord
  businessKey: string
  shipmentId: string
  supabase: FlowClient
}) {
  const router = useRouter()
  const [shipment, setShipment] = useState<Shipment | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [events, setEvents] = useState<EventRow[]>([])
  const [locationName, setLocationName] = useState("")
  const [supplierName, setSupplierName] = useState("")
  const [imeiProducts, setImeiProducts] = useState<string[]>([])
  const [expiryProducts, setExpiryProducts] = useState<string[]>([])
  const [packSizes, setPackSizes] = useState<Record<string, string>>({})
  const capabilities = capabilitiesFor(business.retail_category)
  const electronics = capabilities.imei
  const foodBeverage = capabilities.expiry
  const imeiHold = electronics && imeiProducts.length > 0
  const showUnitWeight = capabilities.weight
  const showFlavor = capabilities.packSize
  const showBatches = capabilities.batches
  const showExpiry = capabilities.expiry && expiryProducts.length > 0
  const [imeiRows, setImeiRows] = useState<string[] | null>(null)
  const [imeiData, setImeiData] = useState<ShipmentImeiData>(emptyShipmentImeis)
  const [receiveQty, setReceiveQty] = useState<Record<string, string>>({})
  const [batchRefs, setBatchRefs] = useState<Record<string, string>>({})
  const [expiries, setExpiries] = useState<Record<string, string>>({})
  const [packageCount, setPackageCount] = useState("")
  const [chargeable, setChargeable] = useState("")
  const [freightRate, setFreightRate] = useState("")
  const [freightSource, setFreightSource] = useState<"projected" | "actual">("projected")
  const [assumedFreight, setAssumedFreight] = useState("")
  const [projectionCount, setProjectionCount] = useState(0)
  const [draftCharges, setDraftCharges] = useState<ChargeDraft[]>(() => chargesToDrafts([]))
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [costsOpen, setCostsOpen] = useState(false)
  const [costsTab, setCostsTab] = useState("freight")
  const [dutyOpened, setDutyOpened] = useState(false)
  const [confirmedDuty, setConfirmedDuty] = useState<ConfirmedDuty | null>(null)
  const canManage = useCanManage(supabase, business.id)
  const [lifecycleOpen, setLifecycleOpen] = useState(false)
  const [compositionOpen, setCompositionOpen] = useState(true)
  const [pending, setPending] = useState(false)
  const savedSnapshot = useRef("")

  const load = useCallback(async () => {
    const shipmentRes = await supabase
      .from("shipments")
      .select(
        "id, reference, name, status, stage, carrier, tracking_number, location_id, supplier_id, origin_country, expected_on, merchandise_total, charge_total, landing_total, allocation_method, discount_percent, origin_currency, origin_to_usd_rate, usd_to_business_rate, freight_per_kg, declared_value, chargeable_weight_kg, package_count_actual, actuals_locked",
      )
      .eq("id", shipmentId)
      .eq("business_id", business.id)
      .maybeSingle()
    if (shipmentRes.error) {
      toast.error(shipmentRes.error.message)
      return
    }
    if (!shipmentRes.data) {
      setShipment(null)
      return
    }
    const row = shipmentRes.data
    const [lineRes, chargeRes, eventRes, locationRes, supplierRes, imeiRes, dutyRes] = await Promise.all([
      supabase
        .from("shipment_lines")
        .select(
          "id, product_id, sku, name, quantity, unit_cost, sell_price, quantity_received, allocated_charge, unit_landing_cost, line_landing_total, unit_weight_grams, batch_reference, expires_on, position",
        )
        .eq("shipment_id", shipmentId)
        .order("position"),
      supabase
        .from("shipment_charges")
        .select("id, kind, amount, recoverable, description, cost_group, source")
        .eq("shipment_id", shipmentId),
      supabase
        .from("shipment_events")
        .select("id, status, stage, note, occurred_at")
        .eq("shipment_id", shipmentId)
        .order("occurred_at"),
      row.location_id
        ? supabase.from("locations").select("name").eq("id", row.location_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      row.supplier_id
        ? supabase.from("suppliers").select("name").eq("id", row.supplier_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      electronics
        ? loadShipmentImeis(supabase, business.id, shipmentId).catch((error: unknown) => {
            toast.error(error instanceof Error ? error.message : "Could not load IMEI numbers")
            return emptyShipmentImeis
          })
        : Promise.resolve(emptyShipmentImeis),
      loadConfirmedDuty(supabase, shipmentId).catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Could not load the duty calculation")
        return null
      }),
    ])
    const productIds = [...new Set((lineRes.data ?? []).map((line) => line.product_id))]
    if (productIds.length > 0) {
      const productRes = await supabase.from("products").select("id, track_imei, track_expiry, pack_size").in("id", productIds)
      const rows = productRes.data ?? []
      setImeiProducts(electronics ? rows.filter((product) => product.track_imei).map((product) => product.id) : [])
      setExpiryProducts(foodBeverage ? rows.filter((product) => product.track_expiry).map((product) => product.id) : [])
      setPackSizes(
        Object.fromEntries(
          rows
            .filter((product) => product.pack_size)
            .map((product) => [product.id, product.pack_size as string]),
        ),
      )
    } else {
      setImeiProducts([])
      setExpiryProducts([])
      setPackSizes({})
    }
    setShipment(row)
    setConfirmedDuty(dutyRes)
    setLines(lineRes.data ?? [])
    setEvents(eventRes.data ?? [])
    setLocationName(locationRes.data?.name ?? "")
    setSupplierName(supplierRes.data?.name ?? "")
    setImeiData(imeiRes)
    const previousRes = await supabase
      .from("shipments")
      .select("id, freight_per_kg, created_at")
      .eq("business_id", business.id)
      .eq("direction", "inbound")
      .neq("id", shipmentId)
      .order("created_at", { ascending: false })
      .limit(5)
    const previousRows = previousRes.data ?? []
    const previousCharges = previousRows.length
      ? (
          await supabase
            .from("shipment_charges")
            .select("id, shipment_id, kind, amount, recoverable, description, cost_group, source")
            .in(
              "shipment_id",
              previousRows.map((item) => item.id),
            )
        ).data ?? []
      : []
    const buckets = new Map<string, number[]>()
    for (const previous of previousRows) {
      const rows = previousCharges.filter((charge) => charge.shipment_id === previous.id)
      for (const line of chargesToDrafts(rows)) {
        if (line.amount.trim() === "" || Number.isNaN(Number(line.amount))) continue
        const values = buckets.get(line.key) ?? []
        values.push(Number(line.amount))
        buckets.set(line.key, values)
      }
    }
    const projected = new Map<string, string>()
    for (const [key, values] of buckets) {
      projected.set(key, String(roundMoney(values.reduce((sum, value) => sum + value, 0) / values.length)))
    }
    const rateSamples = previousRows.map((item) => Number(item.freight_per_kg)).filter((value) => value > 0)
    const assumedRate = rateSamples.length
      ? String(roundMoney(rateSamples.reduce((sum, value) => sum + value, 0) / rateSamples.length))
      : "0"
    setProjectionCount(previousRows.length)
    const ownCharges = chargeRes.data ?? []
    const drafts = chargesToDrafts(ownCharges).map((line) => {
      const assumed = projected.get(line.key) ?? "0"
      const savedActual = line.source === "actual" && line.amount.trim() !== ""
      if (savedActual) return { ...line, assumed, source: "actual" }
      return { ...line, amount: assumed, assumed, source: "projected" }
    })
    const nextPackages = row.package_count_actual === null ? "" : String(row.package_count_actual)
    const nextChargeable = row.chargeable_weight_kg === null ? "" : String(row.chargeable_weight_kg)
    const savedRate = Number(row.freight_per_kg)
    const rateIsProjected = savedRate === 0 || savedRate === Number(assumedRate)
    const nextFreight = rateIsProjected ? assumedRate : String(savedRate)
    const nextFreightSource = rateIsProjected ? "projected" : "actual"
    const nextBatches = Object.fromEntries(
      (lineRes.data ?? []).map((line) => [line.id, line.batch_reference?.trim() || autoBatchReference(line.id)]),
    )
    const nextExpiries = Object.fromEntries(
      (lineRes.data ?? []).map((line) => [line.id, line.expires_on ?? ""]),
    )
    setPackageCount(nextPackages)
    setChargeable(nextChargeable)
    setAssumedFreight(assumedRate)
    setFreightRate(nextFreight)
    setFreightSource(nextFreightSource)
    setDraftCharges(drafts)
    setBatchRefs(nextBatches)
    setExpiries(nextExpiries)
    savedSnapshot.current = JSON.stringify({
      packageCount: nextPackages,
      chargeable: nextChargeable,
      freightRate: nextFreight,
      charges: drafts,
      batches: nextBatches,
      expiries: nextExpiries,
    })
    setReceiveQty((current) => {
      const next = { ...current }
      for (const line of lineRes.data ?? []) {
        const outstanding = Number(line.quantity) - Number(line.quantity_received)
        if (next[line.id] === undefined) next[line.id] = String(outstanding)
      }
      return next
    })
  }, [business.id, electronics, foodBeverage, shipmentId, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const lineImeis = useMemo(() => imeisByLine(imeiData), [imeiData])

  const reloadImeis = useCallback(async () => {
    if (!electronics) {
      setImeiData(emptyShipmentImeis)
      return
    }
    const [next, shipmentRes, eventRes] = await Promise.all([
      loadShipmentImeis(supabase, business.id, shipmentId),
      supabase.from("shipments").select("stage").eq("id", shipmentId).maybeSingle(),
      supabase.from("shipment_events").select("id, status, stage, note, occurred_at").eq("shipment_id", shipmentId).order("occurred_at"),
    ])
    setImeiData(next)
    const stage = shipmentRes.data?.stage
    if (stage) setShipment((current) => (current ? { ...current, stage } : current))
    if (eventRes.data) setEvents(eventRes.data)
  }, [business.id, electronics, shipmentId, supabase])

  const applyDuty = useCallback(
    async (charges?: number) => {
      if (charges !== undefined) {
        const patch = (rows: ChargeDraft[]) =>
          rows.map((charge) =>
            charge.key === "clearance:Duty" ? { ...charge, amount: String(charges), source: "actual", recoverable: false } : charge,
          )
        if (savedSnapshot.current) {
          const snapshot = JSON.parse(savedSnapshot.current) as { charges: ChargeDraft[] }
          savedSnapshot.current = JSON.stringify({ ...snapshot, charges: patch(snapshot.charges) })
        }
        setDraftCharges(patch)
      }
      const [shipmentRes, lineRes, dutyRes] = await Promise.all([
        supabase.from("shipments").select("merchandise_total, charge_total, landing_total").eq("id", shipmentId).maybeSingle(),
        supabase.from("shipment_lines").select("id, allocated_charge, unit_landing_cost, line_landing_total").eq("shipment_id", shipmentId),
        loadConfirmedDuty(supabase, shipmentId).catch(() => null),
      ])
      setConfirmedDuty(dutyRes)
      const totals = shipmentRes.data
      if (totals) setShipment((current) => (current ? { ...current, ...totals } : current))
      const byId = new Map((lineRes.data ?? []).map((line) => [line.id, line]))
      setLines((current) => current.map((line) => ({ ...line, ...byId.get(line.id) })))
    },
    [shipmentId, supabase],
  )

  const detailDirty =
    savedSnapshot.current !== "" &&
    savedSnapshot.current !==
      JSON.stringify({
        packageCount,
        chargeable,
        freightRate,
        charges: draftCharges,
        batches: batchRefs,
        expiries,
      })
  const batchesDirty =
    lines.some(
      (line) => (batchRefs[line.id] ?? "") !== (line.batch_reference?.trim() || autoBatchReference(line.id)),
    ) ||
    lines.some((line) => (expiries[line.id] ?? "") !== (line.expires_on ?? ""))
  const unsaved = useUnsavedChanges(detailDirty)
  const weightGrams = lines.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unit_weight_grams), 0)
  const units = lines.reduce((sum, line) => sum + Number(line.quantity), 0)
  const suggested = suggestedPackages(weightGrams)
  const receivedAny = lines.some((line) => Number(line.quantity_received) > 0)
  const open = shipment ? shipment.status !== "delivered" && shipment.status !== "cancelled" : false
  const draft = shipment?.stage === "draft_order"
  const locked = Boolean(shipment?.actuals_locked) || Boolean(shipment && shipment.status === "delivered")

  const issues = useMemo(() => {
    if (!shipment) return []
    const next: string[] = []
    const missing: string[] = []
    if (packageStatus(packageCount) !== "Actual") missing.push("package count")
    const freightActual =
      freightSource === "actual" ||
      draftCharges.some((charge) => charge.group === "freight" && charge.source === "actual")
    const shippingActual = draftCharges.some(
      (charge) => charge.group === "shipping_company" && charge.source === "actual",
    )
    const clearanceActual = draftCharges.some(
      (charge) => charge.group === "clearance" && charge.source === "actual",
    )
    if (!freightActual) missing.push("freight actuals")
    if (!shippingActual) missing.push("shipping company charges")
    if (!clearanceActual) missing.push("clearance actuals")
    if (missing.length) next.push(`Missing: ${missing.join(", ")}`)
    for (const charge of draftCharges) {
      if (charge.amount.trim() !== "" && (Number.isNaN(Number(charge.amount)) || Number(charge.amount) < 0)) {
        next.push(`${charge.description} needs a number. Zero is allowed.`)
      }
    }
    if (shipment.allocation_method === "weight" && lines.some((line) => !imeiProducts.includes(line.product_id) && Number(line.unit_weight_grams) <= 0)) {
      next.push("A line is missing unit weight.")
    }
    if (foodBeverage && lines.some((line) => expiryProducts.includes(line.product_id) && !expiries[line.id])) {
      next.push("Enter an expiry date for each tracked lot.")
    }
    return next
  }, [draftCharges, expiryProducts, expiries, foodBeverage, freightSource, imeiProducts, lines, packageCount, shipment])

  async function run(action: () => Promise<void>, success = "Shipment updated.") {
    setPending(true)
    try {
      await action()
      toast.success(success)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the shipment")
    } finally {
      setPending(false)
    }
  }

  function actualPayload() {
    return {
      p_shipment_id: shipmentId,
      p_package_count: Number(packageCount),
      p_chargeable_weight_kg: chargeable.trim() === "" ? null : Number(chargeable),
      p_freight_per_kg: freightRate.trim() === "" ? null : Number(freightRate),
      p_batch_references: lines.map((line) => ({
        line_id: line.id,
        batch_reference: (batchRefs[line.id] || "").trim() || autoBatchReference(line.id),
        expires_on: expiries[line.id] || null,
      })),
      p_charges: draftCharges
        .filter((charge) => charge.amount.trim() !== "")
        .map((charge) => ({
          kind: charge.kind,
          amount: Number(charge.amount) || 0,
          cost_group: charge.group,
          source: charge.source === "actual" ? "actual" : "projected",
          recoverable: charge.recoverable,
          description: charge.description,
        })),
    }
  }

  if (!shipment) {
    return <p className="text-sm text-muted-foreground">This shipment is not in the business.</p>
  }

  const upcoming = nextStage(shipment.stage)
  const canAdvance = open && upcoming !== "stock_added"
  const showTransit = shipment.status === "pending" && !draft
  const showCancel = open && !draft && !receivedAny
  const recorded = new Map<string, string>()
  for (const event of events) {
    if (event.stage && !recorded.has(event.stage)) recorded.set(event.stage, event.occurred_at)
  }
  const weightKg = chargeable.trim() === "" ? weightGrams / 1000 : Number(chargeable)
  const typedRate = Number(freightRate)
  const calculatedFreight =
    Number.isNaN(weightKg) || Number.isNaN(typedRate)
      ? 0
      : weightKg * typedRate * Number(shipment.usd_to_business_rate)
  const checkpoints = [
    recorded.has("order_placed"),
    false,
    false,
    recorded.has("at_forwarder"),
    recorded.has("handed_to_freight"),
    recorded.has("arrived"),
    recorded.has("customs"),
    recorded.has("cleared"),
    recorded.has("received"),
    recorded.has("stock_added"),
  ]
  const dated = checkpoints.filter(Boolean).length
  const currentStageIndex = stageIndex(shipment.stage)
  let checkpoint = "Complete"
  for (const phase of phases) {
    const waiting = phase.rows.find((row) => row.stage && !recorded.has(row.stage))
    if (waiting) {
      checkpoint = waiting.label
      break
    }
  }
  const showImei = electronics && (imeiHold || imeiData.holds.length > 0) && !draft && shipment.status !== "cancelled"
  const lineColumns =
    (showImei ? 3 : 1) +
    (showFlavor ? 1 : 0) +
    1 +
    (showUnitWeight ? 2 : 0) +
    1 +
    (showBatches ? 1 : 0) +
    (showExpiry ? 1 : 0)
  const openHolds = imeiData.holds.filter((hold) => hold.status !== "received").length
  const imeiTotals = imeiProgress(imeiData)
  const defaultImeiRow = lines.find((line) => {
    const entry = lineImeis.get(line.id)
    return entry?.open && entry.assigned < entry.units.length
  })?.id ?? null
  const expandedImeiRows = imeiRows ?? (defaultImeiRow ? [defaultImeiRow] : [])
  const toggleImeiRow = (id: string) =>
    setImeiRows(expandedImeiRows.includes(id) ? expandedImeiRows.filter((row) => row !== id) : [...expandedImeiRows, id])
  const keepImeiRow = async (id: string) => {
    setImeiRows((current) => {
      const rows = current ?? expandedImeiRows
      return rows.includes(id) ? rows : [...rows, id]
    })
    await reloadImeis()
  }
  const imeiDone = imeiData.holds.length > 0 && openHolds === 0 && lines.every((line) => Number(line.quantity_received) >= Number(line.quantity))
  const imeiAt = imeiDone ? imeiData.holds.map((hold) => hold.updated_at).sort().at(-1) : undefined
  const milestones: (readonly [string, string])[] = [...lifecycleMilestones]
  if (showImei) milestones.splice(milestones.length - 1, 0, ["IMEI", "imei"])
  let completedMilestones = 0
  for (const [, stage] of milestones) {
    const done = stage === "imei" ? imeiDone || recorded.has("stock_added") : recorded.has(stage) || currentStageIndex > stageIndex(stage)
    if (!done) break
    completedMilestones += 1
  }
  const groupBadge = (group: string) => {
    if (group === "freight" && freightSource === "actual") return "Actual"
    const rows = draftCharges.filter((charge) => charge.group === group)
    if (rows.some((charge) => charge.source === "actual")) return "Actual"
    return "Projected"
  }
  const entered = (group: string) =>
    draftCharges
      .filter((charge) => charge.group === group && charge.amount.trim() !== "" && !charge.recoverable)
      .reduce((sum, charge) => sum + (Number(charge.amount) || 0), 0)
  const freightFromCharge = draftCharges.some((charge) => charge.group === "freight" && charge.source === "actual")
  const freightFigure = freightFromCharge ? entered("freight") : calculatedFreight
  const previewLanding = freightFigure + entered("shipping_company") + entered("clearance")
  const dutyCharge = draftCharges.find((charge) => charge.key === "clearance:Duty")
  const dutyFigure = dutyCharge && !dutyCharge.recoverable ? Number(dutyCharge.amount) || 0 : 0
  const dutyBadge = dutyCharge?.source === "actual" ? "Actual" : "Projected"
  const clearanceBadge = draftCharges.some(
    (charge) => charge.group === "clearance" && charge.key !== "clearance:Duty" && charge.source === "actual",
  )
    ? "Actual"
    : "Projected"
  const lineDuty =
    confirmedDuty &&
    Math.round(confirmedDuty.total * 100) === Math.round(dutyFigure * 100) &&
    Math.round(lines.reduce((sum, line) => sum + (confirmedDuty.lines[line.id] ?? 0), 0) * 100) === Math.round(confirmedDuty.total * 100)
      ? confirmedDuty
      : null
  const sharedLanding = previewLanding - (lineDuty?.total ?? 0)
  const flagMissing = open && !draft && !locked
  const groupMissing = (group: string) => flagMissing && groupBadge(group) !== "Actual"
  const packageMissing = flagMissing && packageStatus(packageCount) !== "Actual"
  const totalCost = Number(shipment.merchandise_total) + previewLanding
  const awaitingActuals = open && !draft && shipment.stage === "received"
  const canSave = open && !receivedAny
  const saveDetails = () => void run(() => callRpc(supabase, "save_shipment_actuals", actualPayload()), "Shipment details saved.")
  const costGroups = chargeGroups
    .map(([group]) => group)
    .filter((group) => group !== "other" || draftCharges.some((charge) => charge.group === group))
  const groupNeedsActuals = (group: string) =>
    group !== "other" && (groupMissing(group) || (group === "freight" && packageMissing))
  const firstCostTab = costGroups.find(groupNeedsActuals) ?? "freight"
  const openCosts = (tab: string) => {
    setCostsTab(tab)
    setCostsOpen(true)
  }

  return (
    <div className="flex flex-col gap-4">
      <UnsavedChangesDialog open={unsaved.open} onStay={unsaved.stay} onLeave={unsaved.leave} />
      <Card>
        <CardHeader className="gap-4">
          <CardDescription>
            <Link className="underline-offset-4 hover:underline" href={`/app/${businessKey}/procurement`}>
              Back to Shipment Tracker
            </Link>
          </CardDescription>
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-xl">{shipment.name || shipment.reference || "Shipment"}</CardTitle>
              <Badge variant="secondary">{draft ? "Draft order" : stageLabel(shipment.stage)}</Badge>
              {shipment.name && shipment.reference ? <span className="text-sm text-muted-foreground">{shipment.reference}</span> : null}
            </div>
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {[
                ["Supplier", supplierName || "Pending"],
                ["Destination", locationName || "Not set"],
                ["Origin", shipment.origin_country || "Not set"],
                ["ETA", shipment.expected_on || "Pending"],
              ].map(([label, value]) => (
                <div key={label} className="flex gap-1.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Total units", quantity(units)],
              ["Purchase cost", money(Number(shipment.merchandise_total), business.currency)],
              ["Landing cost", money(previewLanding, business.currency)],
              ["Total shipment cost", money(totalCost, business.currency)],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-lg border px-3 py-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="truncate font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
        <CardFooter className="flex-wrap gap-2">
              {canAdvance ? (
                <Button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void run(() =>
                      draft
                        ? callRpc(supabase, "convert_shipment_draft", { p_shipment_id: shipment.id })
                        : callRpc(supabase, "set_shipment_stage", {
                            p_shipment_id: shipment.id,
                            p_stage: upcoming,
                            p_note: stageLabel(upcoming),
                          }),
                    )
                  }
                >
                  Advance to {advanceLabel(draft ? "order_placed" : upcoming)}
                </Button>
              ) : null}
              <Button
                type="button"
                variant={awaitingActuals ? "default" : "outline"}
                onClick={() => openCosts(locked ? "summary" : firstCostTab)}
              >
                Shipment costs
                {flagMissing && issues.length > 0 ? (
                  <Badge variant="destructive">Actuals needed</Badge>
                ) : null}
              </Button>
              {showTransit ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    void run(() =>
                      callRpc(supabase, "set_shipment_status", {
                        p_shipment_id: shipment.id,
                        p_status: "in_transit",
                        p_note: "Marked in transit",
                      }),
                    )
                  }
                >
                  Mark in transit
                </Button>
              ) : null}
              {showCancel ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="sm:ml-auto"
                  disabled={pending}
                  onClick={() =>
                    void run(() =>
                      callRpc(supabase, "set_shipment_status", {
                        p_shipment_id: shipment.id,
                        p_status: "cancelled",
                        p_note: "Cancelled",
                      }),
                    )
                  }
                >
                  Cancel shipment
                </Button>
              ) : null}
              {draft ? (
                <Button variant="outline" render={<Link href={`/app/${businessKey}/procurement/${shipment.id}/edit`} />} nativeButton={false}>
                  Edit draft order
                </Button>
              ) : null}
              {draft ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={pending}
                  onClick={() =>
                    void run(async () => {
                      await callRpc(supabase, "delete_shipment_draft", { p_shipment_id: shipment.id })
                      router.push(`/app/${businessKey}/procurement/drafts`)
                    })
                  }
                >
                  Delete
                </Button>
              ) : null}
        </CardFooter>
      </Card>

      <Collapsible open={lifecycleOpen} onOpenChange={setLifecycleOpen}>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground">Shipment progress</p>
              <CardTitle>Shipment Lifecycle</CardTitle>
              <CardDescription>
                {dated} / 10 · {checkpoint}
              </CardDescription>
            </div>
            <CollapsibleTrigger className="inline-flex shrink-0 items-center rounded-md border px-3 py-1.5 text-xs font-medium">
              {lifecycleOpen ? "Collapse" : "Expand"}
            </CollapsibleTrigger>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {lifecycleOpen ? null : (
            <Timeline orientation="horizontal" value={completedMilestones} className="w-full">
              {milestones.map(([label, stage], index) => {
                const when = stage === "imei" ? imeiAt : recorded.get(stage)
                return (
                  <TimelineItem key={stage} step={index + 1}>
                    <TimelineHeader>
                      <TimelineTitle>{label}</TimelineTitle>
                    </TimelineHeader>
                    <TimelineIndicator />
                    <TimelineSeparator />
                    <TimelineContent>{when ? formatInZone(when, business.timezone, { day: "numeric", month: "short", year: "numeric" }) : "Pending"}</TimelineContent>
                  </TimelineItem>
                )
              })}
            </Timeline>
          )}
          <CollapsibleContent className="flex flex-col">
            {phases.map((phase) => (
              <section key={phase.title} className="border-t py-4">
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">{phase.title}</p>
                    <p className="font-medium">{phase.note}</p>
                  </div>
                  <Badge variant={recorded.has(phase.to) ? "positive" : "outline"}>
                    {recorded.has(phase.to) ? "Done" : "Pending"}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {(showImei && phase.to === "stock_added"
                    ? phase.rows.flatMap((row) => (row.stage === "stock_added" ? [{ label: "Date IMEI Numbers Assigned", stage: "imei" }, row] : [row]))
                    : [...phase.rows]
                  ).map((row) => {
                    const when = row.stage === "imei" ? imeiAt : row.stage ? recorded.get(row.stage) : undefined
                    return (
                      <div key={row.label}>
                        <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">{row.label}</p>
                        <p className="text-sm">{when ? formatInZone(when, business.timezone) : "Pending"}</p>
                      </div>
                    )
                  })}
                  <div>
                    <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">{phase.duration}</p>
                    <p className="text-sm">{spanLabel(recorded.get(phase.from), recorded.get(phase.to))}</p>
                  </div>
                </div>
              </section>
            ))}
          </CollapsibleContent>
        </CardContent>
      </Card>
      </Collapsible>

      <Collapsible open={compositionOpen} onOpenChange={setCompositionOpen}>
      <Card id="shipment-imei" className="scroll-mt-4">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground">Shipment composition</p>
              <CardTitle>Shipment Lines</CardTitle>
              <CardDescription>
                {quantity(units)} units · {lines.length} SKUs
                {showUnitWeight ? ` · ${quantity(weightGrams / 1000)} kg` : chargeable.trim() !== "" ? ` · ${quantity(Number(chargeable) || 0)} kg` : ""}
                {showImei && imeiTotals.open ? ` · ${imeiTotals.assigned} of ${imeiTotals.total} IMEIs assigned` : null}
                {showImei && !imeiTotals.open && imeiData.holds.length > 0 ? " · IMEIs in inventory" : null}
              </CardDescription>
            </div>
            <CollapsibleTrigger className="inline-flex shrink-0 items-center rounded-md border px-3 py-1.5 text-xs font-medium">
              {compositionOpen ? "Collapse" : "Expand"}
            </CollapsibleTrigger>
          </div>
        </CardHeader>
        <CollapsibleContent>
        <CardContent>
            <div className="overflow-hidden rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    {showImei ? <TableHead className="w-px px-1" /> : null}
                    <TableHead>SKU / Product</TableHead>
                    {showImei ? <TableHead>IMEI</TableHead> : null}
                    {showFlavor ? <TableHead>Pack size</TableHead> : null}
                    <TableHead>Qty</TableHead>
                    {showUnitWeight ? <TableHead>Unit Weight</TableHead> : null}
                    {showUnitWeight ? <TableHead>Line Weight</TableHead> : null}
                    <TableHead>Landed Cost / Unit</TableHead>
                    {showBatches ? <TableHead>Lot</TableHead> : null}
                    {showExpiry ? <TableHead>Expiry</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((line) => {
                    const imeis = showImei ? lineImeis.get(line.id) : undefined
                    const expanded = Boolean(imeis) && expandedImeiRows.includes(line.id)
                    return (
                    <Fragment key={line.id}>
                    <TableRow>
                      {showImei ? (
                        <TableCell className="w-px px-1">
                          {imeis ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-expanded={expanded}
                              aria-label={`${expanded ? "Hide" : "Show"} IMEIs for ${line.name}`}
                              onClick={() => toggleImeiRow(line.id)}
                            >
                              <ChevronRight className={`transition-transform duration-300 ease-out ${expanded ? "rotate-90" : ""}`} />
                            </Button>
                          ) : null}
                        </TableCell>
                      ) : null}
                      <TableCell className={showImei ? "max-sm:min-w-24 max-sm:px-1 max-sm:whitespace-normal max-sm:break-words" : undefined}>
                        <div className="font-medium">{line.name}</div>
                        <div className="text-muted-foreground">{line.sku}</div>
                      </TableCell>
                      {showImei ? (
                        <TableCell className="max-sm:px-1">
                          {imeis?.open ? (
                            <div className="flex items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-1">
                              <span className="tabular-nums">
                                {imeis.assigned} / {imeis.units.length}
                              </span>
                              <PasteImeis supabase={supabase} line={imeis} productName={line.name} onChanged={() => keepImeiRow(line.id)} />
                            </div>
                          ) : imeis ? (
                            <StatusBadge status="completed" label="In inventory" capitalize={false} />
                          ) : imeiProducts.includes(line.product_id) ? (
                            <span className="text-muted-foreground">Pending</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      ) : null}
                      {showFlavor ? (
                        <TableCell className="text-muted-foreground">{packSizes[line.product_id] || "—"}</TableCell>
                      ) : null}
                      <TableCell>{quantity(Number(line.quantity))}</TableCell>
                      {showUnitWeight ? <TableCell>{quantity(Number(line.unit_weight_grams))} g</TableCell> : null}
                      {showUnitWeight ? <TableCell>{quantity(Number(line.quantity) * Number(line.unit_weight_grams))} g</TableCell> : null}
                      <TableCell>{money(Number(line.unit_landing_cost), business.currency)}</TableCell>
                      {showBatches ? (
                      <TableCell>
                        <Input
                          className="w-36"
                          value={batchRefs[line.id] || autoBatchReference(line.id)}
                          disabled={locked || Number(line.quantity_received) >= Number(line.quantity)}
                          onChange={(event) =>
                            setBatchRefs((current) => ({
                              ...current,
                              [line.id]:
                                event.target.value.trim() === ""
                                  ? autoBatchReference(line.id)
                                  : event.target.value,
                            }))
                          }
                        />
                      </TableCell>
                      ) : null}
                      {showExpiry ? (
                        <TableCell>
                          {expiryProducts.includes(line.product_id) ? (
                            <Input
                              className="w-36"
                              type="date"
                              value={expiries[line.id] ?? ""}
                              disabled={locked || Number(line.quantity_received) >= Number(line.quantity)}
                              onValueChange={(value) =>
                                setExpiries((current) => ({
                                  ...current,
                                  [line.id]: value,
                                }))
                              }
                            />
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      ) : null}
                    </TableRow>
                    {expanded && imeis ? (
                      <LineImeiRows
                        supabase={supabase}
                        line={imeis}
                        productName={line.name}
                        columns={lineColumns}
                        onChanged={async () => {
                          setImeiRows((current) => current ?? expandedImeiRows)
                          await reloadImeis()
                        }}
                      />
                    ) : null}
                    </Fragment>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
            {batchesDirty && canSave && !locked && !receivedAny ? (
              <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                <p className="text-sm text-muted-foreground">Batch references have unsaved changes.</p>
                <Button type="button" disabled={pending} onClick={saveDetails}>
                  Save
                </Button>
              </div>
            ) : null}
            {showImei ? (
              <ShipmentImeiFooter
                business={business}
                businessKey={businessKey}
                supabase={supabase}
                shipmentId={shipment.id}
                locationId={shipment.location_id}
                locationName={locationName}
                lines={lines}
                data={imeiData}
                onChanged={reloadImeis}
                onOpenCosts={open ? () => openCosts(firstCostTab) : undefined}
              />
            ) : null}
        </CardContent>
        </CollapsibleContent>
      </Card>
      </Collapsible>

      <Dialog
        open={costsOpen}
        onOpenChange={(next) => {
          setCostsOpen(next)
          if (!next) setDutyOpened(false)
        }}
      >
        <DialogContent
          className={`flex h-[90dvh] flex-col overflow-hidden ${costsTab === "duty" ? "sm:max-w-[min(96vw,110rem)]" : "sm:max-w-4xl"}`}
        >
          <DialogHeader className="pr-8">
            <DialogTitle>Shipment costs</DialogTitle>
            <DialogDescription>{shipment.name || shipment.reference || "Shipment"}</DialogDescription>
          </DialogHeader>
          <Tabs
            value={costsTab}
            onValueChange={(value) => {
              setCostsTab(String(value))
              if (value === "duty" || costsTab === "duty") setDutyOpened(true)
            }}
            className="min-h-0 flex-1"
          >
            <div className="no-scrollbar shrink-0 overflow-x-auto">
              <TabsList>
                <TabsTrigger value="exchange" className="px-2.5">Exchange rates</TabsTrigger>
                {costGroups.map((group) => (
                  <Fragment key={group}>
                  <TabsTrigger value={group} className="px-2.5">
                    {group === "shipping_company" ? "Shipping" : groupLabel(group)}
                    {groupNeedsActuals(group) ? (
                      <span className="size-1.5 rounded-full bg-destructive">
                        <span className="sr-only">Actuals needed</span>
                      </span>
                    ) : null}
                  </TabsTrigger>
                  {group === "clearance" ? <TabsTrigger value="duty" className="px-2.5">Duty</TabsTrigger> : null}
                  </Fragment>
                ))}
                <TabsTrigger value="summary" className="px-2.5">Cost summary</TabsTrigger>
              </TabsList>
            </div>
            <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4 py-1">
          <TabsContent value="exchange" className="flex flex-col gap-3">
            <p className="text-muted-foreground">Exchange rates and discount for this shipment. Carried over from the draft.</p>
            <Card>
              <CardHeader className="border-b">
                <CardTitle>Exchange rates</CardTitle>
              </CardHeader>
              <CardContent>
                <FieldGrid>
                  <ValueCard label="Origin -> USD Exchange Rate" value={String(shipment.origin_to_usd_rate)} badge={<Badge variant="secondary">Carried over</Badge>} />
                  <ValueCard label={`USD -> ${business.currency} Exchange Rate`} value={String(shipment.usd_to_business_rate)} badge={<Badge variant="secondary">Carried over</Badge>} />
                  <ValueCard label="Discount %" value={`${Number(shipment.discount_percent).toFixed(2)}%`} badge={<Badge variant="secondary">Carried over</Badge>} />
                </FieldGrid>
              </CardContent>
            </Card>
          </TabsContent>

            {costGroups.map((group) => (
              <TabsContent key={group} value={group} className="flex flex-col gap-3">
                <p className="text-muted-foreground">
                  Every figure starts as a projection from the last 5 shipments. Type a number and that figure, plus its
                  summary line, turns Actual. A red badge marks a required actual that is still missing.
                </p>
                <Card>
                  <CardHeader className="border-b">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle>{group === "shipping_company" ? "Shipping Company Charges" : groupLabel(group)}</CardTitle>
                      <div className="flex items-center gap-2">
                        {figureBadge(groupBadge(group), group !== "other" && groupMissing(group))}
                        <span className="font-medium tabular-nums">
                          {money(group === "freight" ? freightFigure : entered(group), business.currency)}
                        </span>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <FieldGrid>
                      {group === "freight" ? (
                        <>
                          <ValueCard
                            label="Calculated Shipment Weight"
                            value={`${quantity(showUnitWeight ? weightGrams / 1000 : chargeable.trim() === "" ? 0 : Number(chargeable) || 0)} kg`}
                          />
                          <ValueCard
                            label="Chargeable Weight Used"
                            value={`${quantity(chargeable.trim() === "" ? weightGrams / 1000 : Number(chargeable) || 0)} kg`}
                          />
                          <FieldCard
                            label="USD per kg"
                            badge={figureBadge(figureStatus(freightSource), groupMissing("freight") && freightSource !== "actual")}
                            quiet={freightSource !== "actual"}
                            hint={projectionHint(assumedFreight, "USD", projectionCount, figureStatus(freightSource))}
                          >
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={freightRate}
                              disabled={locked || receivedAny}
                              onValueChange={(value) => {
                                setFreightRate(value)
                                setFreightSource("actual")
                              }}
                            />
                          </FieldCard>
                          <FieldCard label="Chargeable weight kg">
                            <Input
                              type="number"
                              min="0"
                              step="0.001"
                              value={chargeable}
                              disabled={locked || receivedAny}
                              onValueChange={setChargeable}
                            />
                          </FieldCard>
                          <FieldCard
                            label="Package Count"
                            badge={figureBadge(packageStatus(packageCount), packageMissing)}
                            quiet={packageStatus(packageCount) !== "Actual"}
                            hint={packageStatus(packageCount) === "Actual" ? "Confirmed by forwarder" : `Pending. Suggested ${suggested}. Required before inventory is applied.`}
                          >
                            <div className="flex gap-2">
                              <Input
                                type="number"
                                min="0"
                                step="1"
                                value={packageCount}
                                disabled={locked || receivedAny}
                                onValueChange={setPackageCount}
                              />
                              <Button
                                type="button"
                                variant="outline"
                                disabled={locked || receivedAny}
                                onClick={() => setPackageCount(String(suggested))}
                              >
                                Use {suggested}
                              </Button>
                            </div>
                          </FieldCard>
                        </>
                      ) : null}
                      {draftCharges
                        .filter((charge) => charge.group === group)
                        .map((charge) => {
                          const status = figureStatus(charge.source)
                          const missing = groupMissing(charge.group) && status !== "Actual"
                          return (
                          <FieldCard
                            key={charge.key}
                            label={chargeLabel(charge.description)}
                            badge={figureBadge(status, missing)}
                            quiet={status !== "Actual"}
                            hint={projectionHint(charge.assumed, business.currency, projectionCount, status)}
                          >
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={charge.amount}
                              disabled={locked || receivedAny}
                              onValueChange={(value) =>
                                setDraftCharges((current) =>
                                  current.map((item) =>
                                    item.key === charge.key ? { ...item, amount: value, source: "actual" } : item,
                                  ),
                                )
                              }
                            />
                          </FieldCard>
                          )
                        })}
                    </FieldGrid>
                  </CardContent>
                </Card>
              </TabsContent>
            ))}

        {dutyOpened || costsTab === "duty" ? (
          <TabsContent value="duty" keepMounted>
            <ShipmentDuty
              business={business}
              businessKey={businessKey}
              supabase={supabase}
              shipment={shipment}
              freight={freightFigure}
              costsEditable={open && !draft && !locked && !receivedAny}
              canManage={canManage}
              onConfirmed={(charges) => void applyDuty(charges)}
              onReopened={() => void applyDuty()}
            />
          </TabsContent>
        ) : null}

        <TabsContent value="summary" className="flex flex-col gap-3">
          <p className="text-muted-foreground">
            Primary totals use the same figures as the inputs. A line stays Projected until you type over it, then the
            summary badge turns Actual.
          </p>
          <Card>
            <CardHeader className="border-b">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Cost summary</CardTitle>
                <span className="font-medium tabular-nums">{money(totalCost, business.currency)}</span>
              </div>
            </CardHeader>
            <CardContent className="divide-y">
              <CostRow label="Purchase Cost (Products)" badge={<StatusBadge status="Projected" />} quiet value={money(Number(shipment.merchandise_total), business.currency)} />
              <CostRow label="Declared Value USD" badge={<Badge variant="secondary">Auto</Badge>} value={money(Number(shipment.declared_value), "USD")} />
              <CostRow label="Freight Total" badge={figureBadge(groupBadge("freight"), groupMissing("freight"))} quiet={groupBadge("freight") !== "Actual"} value={money(freightFigure, business.currency)} />
              <CostRow label="Shipping Company Total" badge={figureBadge(groupBadge("shipping_company"), groupMissing("shipping_company"))} quiet={groupBadge("shipping_company") !== "Actual"} value={money(entered("shipping_company"), business.currency)} />
              <CostRow label="Clearance Total" badge={figureBadge(clearanceBadge, groupMissing("clearance"))} quiet={clearanceBadge !== "Actual"} value={money(entered("clearance") - dutyFigure, business.currency)} />
              <CostRow label="Duty Total" badge={figureBadge(dutyBadge, groupMissing("clearance"))} quiet={dutyBadge !== "Actual"} value={money(dutyFigure, business.currency)} />
            </CardContent>
            <CardFooter className="flex-col items-stretch gap-2">
              <Summary emphasis label="Landing Cost Total" value={money(previewLanding, business.currency)} />
              <Summary emphasis label="Total Shipment Cost" value={money(totalCost, business.currency)} />
            </CardFooter>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <CardTitle>Line-level batch cost</CardTitle>
                  <CardDescription>
                    {lineDuty
                      ? `Duty and revenue fees are applied per product. Other landing costs are shared by ${shipment?.allocation_method === "quantity" ? "quantity" : shipment?.allocation_method === "value" ? "merchandise value" : "shipment weight"}.`
                      : `Line costs allocate shared landing cost by ${shipment?.allocation_method === "quantity" ? "quantity" : shipment?.allocation_method === "value" ? "merchandise value" : "shipment weight"}.`}
                  </CardDescription>
                </div>
                <Badge variant="secondary">
                  {shipment?.allocation_method === "quantity"
                    ? "Quantity-allocated"
                    : shipment?.allocation_method === "value"
                      ? "Value-allocated"
                      : "Weight-allocated"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="grid gap-2.5 md:grid-cols-2">
          {lines.map((line) => {
            const lineWeight = Number(line.quantity) * Number(line.unit_weight_grams)
            const quantityShare = units > 0 ? (Number(line.quantity) / units) * 100 : 0
            const share = shipment?.allocation_method === "quantity"
              ? quantityShare
              : weightGrams > 0 ? (lineWeight / weightGrams) * 100 : 0
            const purchase = Number(line.quantity) * Number(line.unit_cost)
            const allocated = Number(line.allocated_charge) - (lineDuty?.lines[line.id] ?? 0)
            const duty = lineDuty?.lines[line.id] ?? 0
            const finalLine = purchase + allocated + duty
            const finalUnit = Number(line.quantity) > 0 ? finalLine / Number(line.quantity) : 0
            const lineMargin = margin(Number(line.sell_price), finalUnit)
            return (
              <div key={line.id} className="flex flex-col gap-3 rounded-xl border px-4 py-3">
                <div>
                  <div className="font-medium">{line.name}</div>
                  <div className="text-muted-foreground">
                    {line.sku} · Qty {quantity(Number(line.quantity))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Summary quiet label="Purchase cost subtotal" value={money(purchase, business.currency)} />
                  <Summary quiet label="Allocated landing cost" value={money(allocated, business.currency)} />
                  {lineDuty ? <Summary quiet label="Duty and revenue fee" value={money(duty, business.currency)} /> : null}
                  <Summary quiet label={shipment?.allocation_method === "quantity" ? "Quantity share" : "Weight share"} value={`${share.toFixed(2)}%`} />
                </div>
                <div className="flex flex-col gap-1.5 border-t pt-3">
                  <Summary emphasis label="Final line batch cost" value={money(finalLine, business.currency)} />
                  <Summary emphasis label="Final landed unit" value={money(finalUnit, business.currency)} />
                  <Summary quiet label="Profit margin" value={lineMargin === null ? "—" : `${(lineMargin * 100).toFixed(2)}%`} />
                </div>
              </div>
            )
          })}
            </CardContent>
          </Card>

          {open && !draft && lines.some((line) => Number(line.quantity_received) < Number(line.quantity)) ? (
            <Card>
              <CardHeader className="border-b">
                <CardTitle>Partial receiving</CardTitle>
                <CardDescription>Receive part of a line before confirming the whole shipment.</CardDescription>
              </CardHeader>
              <CardContent className="divide-y">
                {lines.map((line) => {
                  const left = Number(line.quantity) - Number(line.quantity_received)
                  if (left <= 0) return null
                  return (
                    <div key={line.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="font-medium">{line.name}</div>
                        <div className="text-muted-foreground">{quantity(left)} outstanding</div>
                      </div>
                      <label className="flex items-center gap-2 text-muted-foreground">
                        Quantity
                        <Input
                          className="w-28 text-foreground"
                          type="number"
                          min="0.001"
                          step="0.001"
                          max={left}
                          value={receiveQty[line.id] ?? String(left)}
                          onChange={(event) =>
                            setReceiveQty((current) => ({ ...current, [line.id]: event.target.value }))
                          }
                        />
                      </label>
                    </div>
                  )
                })}
              </CardContent>
              <CardFooter className="justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  const payload = lines
                    .map((line) => ({
                      line_id: line.id,
                      quantity: Number(receiveQty[line.id] || 0),
                      outstanding: Number(line.quantity) - Number(line.quantity_received),
                    }))
                    .filter((line) => line.quantity > 0 && line.quantity < line.outstanding)
                    .map(({ line_id, quantity: qty }) => ({
                      line_id,
                      quantity: qty,
                      expires_on: expiries[line_id] || null,
                      lot_code: (batchRefs[line_id] || "").trim() || autoBatchReference(line_id),
                    }))
                  if (payload.length === 0) {
                    throw new Error(
                      imeiHold
                        ? "Enter a partial quantity. The final units are ready for IMEI assignment when you confirm actuals."
                        : "Enter a partial quantity. The final units are applied when you confirm actuals.",
                    )
                  }
                  await callRpc(supabase, "receive_shipment", { p_shipment_id: shipment.id, p_lines: payload })
                })
              }
            >
              Receive partial quantities
            </Button>
              </CardFooter>
            </Card>
          ) : null}
          {openHolds > 0 ? (
            <p className="text-sm text-muted-foreground">
              Phone units wait on this shipment until every IMEI is assigned.{" "}
              <a
                className="underline-offset-4 hover:underline"
                href="#shipment-imei"
                onClick={(event) => {
                  event.preventDefault()
                  setCompositionOpen(true)
                  if (expandedImeiRows.length === 0) setImeiRows(null)
                  setCostsOpen(false)
                  setDutyOpened(false)
                  setTimeout(() => document.getElementById("shipment-imei")?.scrollIntoView({ behavior: "smooth", block: "start" }), 200)
                }}
              >
                Assign IMEI numbers
              </a>
            </p>
          ) : null}
        </TabsContent>
            </div>
          </Tabs>
          <DialogFooter className="shrink-0 flex-col sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <div className="font-medium tabular-nums">Total shipment cost {money(totalCost, business.currency)}</div>
              {locked ? (
                <p className="text-muted-foreground">Costs are locked.</p>
              ) : issues.length > 0 ? (
                <ul className="text-destructive">
                  {issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">Actuals are ready.</p>
              )}
            </div>
            {open ? (
              <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row">
                <Button type="button" variant="outline" disabled={pending || !canSave} onClick={saveDetails}>
                  Save Shipment Details
                </Button>
                {!draft ? (
                  <Button type="button" disabled={pending} onClick={() => setConfirmOpen(true)}>
                    {imeiHold ? "Confirm actuals and assign IMEIs" : "Confirm actuals and apply inventory"}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Confirm actuals</DialogTitle>
            <DialogDescription>
              {imeiHold
                ? "This locks the costs and opens IMEI assignment on this shipment. Phones enter inventory after every IMEI is assigned."
                : "This locks the costs and posts the outstanding quantity."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 text-sm">
            <Summary label="Package count" value={packageCount || "Missing"} />
            <Summary label="Freight total" value={money(freightFigure, business.currency)} />
            <Summary label="Shipping company total" value={money(entered("shipping_company"), business.currency)} />
            <Summary label="Clearance total" value={money(entered("clearance"), business.currency)} />
            <Summary label="Actual landed cost" value={money(Number(shipment.landing_total), business.currency)} />
            {lines.map((line) => (
              <Summary
                key={line.id}
                label={`${line.sku} cost / unit`}
                value={money(Number(line.unit_landing_cost), business.currency)}
              />
            ))}
            {issues.length > 0 ? (
              <ul className="list-disc pl-4 text-destructive">
                {issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">Required actuals are present.</p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              disabled={pending || issues.length > 0}
              onClick={() =>
                void run(async () => {
                  await callRpc(supabase, "confirm_shipment_actuals", actualPayload())
                  setConfirmOpen(false)
                  setCostsOpen(false)
                })
              }
            >
              {imeiHold ? "Confirm and assign IMEIs" : "Apply inventory"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function spanLabel(from: string | undefined, to: string | undefined) {
  if (!from || !to) return "Duration: pending"
  const days = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000)
  return `${days} days`
}

function CostRow({
  label,
  badge,
  value,
  quiet = false,
}: {
  label: string
  badge: React.ReactNode
  value: string
  quiet?: boolean
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_6rem_9rem]">
      <span className="text-muted-foreground">{label}</span>
      <span className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1 sm:justify-self-end">{badge}</span>
      <span className={`col-start-2 row-span-2 row-start-1 text-right tabular-nums sm:col-start-3 sm:row-span-1 ${quiet ? "text-muted-foreground" : "font-medium"}`}>
        {value}
      </span>
    </div>
  )
}

function Summary({
  label,
  value,
  emphasis = false,
  quiet = false,
}: {
  label: string
  value: string
  emphasis?: boolean
  quiet?: boolean
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 ${emphasis ? "font-medium" : quiet ? "text-muted-foreground" : ""}`}
    >
      <span>{label}</span>
      <span className="shrink-0 text-right tabular-nums">{value}</span>
    </div>
  )
}

