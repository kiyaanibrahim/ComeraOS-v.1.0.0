"use client"

import { useEffect, useState } from "react"

import { FinanceSelect } from "@/components/financials/finance-shell"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/sonner"
import { quantity } from "@/lib/flow/format"
import { parseImeis } from "@/lib/imei"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type Warehouse = { id: string; name: string }
type Balance = { product_id: string; location_id: string; quantity: number }
type UnitChoice = { id: string; name: string; factor: number }

export function AdjustStockDialog({
  open,
  productId,
  productName,
  locationId,
  warehouses,
  balances,
  business,
  supabase,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  productId: string | null
  productName: string
  locationId: string | null
  warehouses: Warehouse[]
  balances: Balance[]
  business: BusinessRecord
  supabase: FlowClient
  onOpenChange: (open: boolean) => void
  onSaved: () => Promise<void>
}) {
  const [reason, setReason] = useState("correction")
  const [direction, setDirection] = useState("remove")
  const [qty, setQty] = useState("")
  const [note, setNote] = useState("")
  const [warehouseId, setWarehouseId] = useState(locationId || warehouses[0]?.id || "")
  const [units, setUnits] = useState<UnitChoice[]>([])
  const [unitId, setUnitId] = useState("base")
  const [pending, setPending] = useState(false)
  const [trackImei, setTrackImei] = useState(false)
  const [imeiText, setImeiText] = useState("")
  const [stockImeis, setStockImeis] = useState<string[]>([])

  useEffect(() => {
    if (!open || !productId) return
    let cancelled = false
    void (async () => {
      const product = await supabase.from("products").select("track_imei").eq("id", productId).maybeSingle()
      if (!cancelled) setTrackImei(Boolean(product.data?.track_imei))
      const { data, error } = await supabase
        .from("product_units")
        .select("id, name, factor, is_default, is_base")
        .eq("business_id", business.id)
        .eq("product_id", productId)
        .order("position")
      if (cancelled) return
      if (error) {
        toast.error(error.message)
        setUnits([])
        setUnitId("base")
        return
      }
      const next = (data ?? []).map((unit) => ({
        id: unit.id,
        name: unit.name,
        factor: Number(unit.factor),
      }))
      setUnits(next)
      setUnitId(data?.find((unit) => unit.is_default)?.id || data?.find((unit) => unit.is_base)?.id || next[0]?.id || "base")
    })()
    return () => {
      cancelled = true
    }
  }, [business.id, locationId, open, productId, supabase, warehouses])

  useEffect(() => {
    if (!open || !productId || !warehouseId || !trackImei) {
      setStockImeis([])
      return
    }
    let cancelled = false
    void supabase
      .from("product_imeis")
      .select("imei")
      .eq("business_id", business.id)
      .eq("product_id", productId)
      .eq("location_id", warehouseId)
      .eq("status", "in_stock")
      .then(({ data }) => {
        if (!cancelled) setStockImeis((data ?? []).map((row) => row.imei).filter((imei): imei is string => Boolean(imei)))
      })
    return () => {
      cancelled = true
    }
  }, [business.id, open, productId, supabase, trackImei, warehouseId])

  const warehouseName = warehouses.find((warehouse) => warehouse.id === warehouseId)?.name ?? "warehouse"
  const onHand =
    balances.find((row) => row.product_id === productId && row.location_id === warehouseId)?.quantity ?? 0
  const unitItems = Object.fromEntries(
    (units.length ? units : [{ id: "base", name: "each", factor: 1 }]).map((unit) => [unit.id, unit.name]),
  )

  async function submit() {
    if (!productId || !warehouseId) {
      toast.error("Choose a warehouse.")
      return
    }
    const amount = Number(qty)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a quantity greater than zero.")
      return
    }
    const factor = units.find((unit) => unit.id === unitId)?.factor ?? 1
    const signed = (direction === "remove" ? -1 : 1) * amount * factor
    const imeis = parseImeis(imeiText)
    if (trackImei && imeis.length !== Math.abs(signed)) {
      toast.error("Enter one IMEI for each unit.")
      return
    }
    setPending(true)
    try {
      await callRpc(supabase, "adjust_inventory", {
        p_business_id: business.id,
        p_product_id: productId,
        p_location_id: warehouseId,
        p_quantity: signed,
        p_reason: reason,
        ...(note.trim() ? { p_reference: note.trim() } : {}),
        ...(trackImei ? { p_imeis: imeis } : {}),
      })
      toast.success("Stock adjusted.")
      onOpenChange(false)
      await onSaved()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not adjust stock.")
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            {productName} at {warehouseName}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label>Adjustment type</Label>
            <FinanceSelect
              value={reason}
              onValueChange={setReason}
              items={{ correction: "Correction", wastage: "Wastage", damaged: "Damaged" }}
              className="w-full"
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Direction</Label>
            <FinanceSelect
              value={direction}
              onValueChange={setDirection}
              items={{ remove: "Take off stock", add: "Add to stock" }}
              className="w-full"
            />
          </div>
          {!locationId ? (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Warehouse</Label>
              <FinanceSelect
                value={warehouseId || "none"}
                onValueChange={(value) => setWarehouseId(value === "none" ? "" : value)}
                items={{ none: "Warehouse", ...Object.fromEntries(warehouses.map((warehouse) => [warehouse.id, warehouse.name])) }}
                className="w-full"
              />
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <Label htmlFor="adjust-qty">Quantity</Label>
            <Input id="adjust-qty" type="number" min="0" step="0.001" value={qty} onValueChange={setQty} />
          </div>
          <div className="grid gap-1.5">
            <Label>Unit</Label>
            <FinanceSelect value={unitId} onValueChange={setUnitId} items={unitItems} className="w-full" />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="adjust-note">Note</Label>
            <Textarea id="adjust-note" value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm sm:col-span-2">
            {quantity(Number(onHand))} on hand at {warehouseName}.
          </p>
          {trackImei ? (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="adjust-imei">IMEI numbers</Label>
              <Textarea
                id="adjust-imei"
                value={imeiText}
                onChange={(event) => setImeiText(event.target.value)}
                placeholder={direction === "remove" ? "IMEIs to take off stock" : "One IMEI per unit added"}
              />
              {direction === "remove" && stockImeis.length > 0 ? (
                <p className="text-sm text-muted-foreground">In stock: {stockImeis.join(", ")}</p>
              ) : null}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {pending ? "Adjusting…" : "Adjust stock"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
