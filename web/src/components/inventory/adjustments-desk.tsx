"use client"

import { ChevronRight } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { FlowFrame } from "@/components/flow/flow-frame"
import { StatusBadge } from "@/components/status-badge"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { TableSkeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { money } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { AdjustmentSheet, adjustmentTypes } from "@/components/inventory/adjustment-sheet"
import { InventoryProductPicker } from "@/components/inventory/product-picker"
import { parseImeis } from "@/lib/imei"
import { stockLocations } from "@/lib/locations"
import { formatInZone } from "@/lib/zoned-time"

type AdjustmentRow = {
  id: string
  number: string
  location_id: string
  adj_type: string
  reason: string | null
  status: string
  item_count: number
  value: number
  created_at: string
}

export function AdjustmentsDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame businessKey={businessKey} title="Adjustments" description="Draft or post stock corrections, wastage, and damage.">
      {({ business, supabase }) => <Adjustments business={business} supabase={supabase} />}
    </FlowFrame>
  )
}

function Adjustments({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const canManage = useCanManage(supabase, business.id)
  const [rows, setRows] = useState<AdjustmentRow[]>([])
  const [locations, setLocations] = useState<Record<string, string>>({})
  const [locationList, setLocationList] = useState<{ id: string; name: string }[]>([])
  const [products, setProducts] = useState<{ id: string; name: string; sku: string; barcode: string | null; track_imei: boolean }[]>([])
  const [filter, setFilter] = useState("all")
  const [locationId, setLocationId] = useState("all")
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(false)
  const [viewing, setViewing] = useState<AdjustmentRow | null>(null)
  const [viewVersion, setViewVersion] = useState(0)
  const [pending, setPending] = useState(false)
  const [form, setForm] = useState({ locationId: "", adjType: "correction", reason: "", productId: "", quantity: "", direction: "remove", imeis: "" })

  const load = useCallback(async () => {
    const [adjRes, locationRes, productRes] = await Promise.all([
      supabase.from("stock_adjustments").select("id, number, location_id, adj_type, reason, status, item_count, value, created_at").eq("business_id", business.id).order("created_at", { ascending: false }),
      supabase.from("locations").select("id, name, kind, parent_store_id").eq("business_id", business.id).order("name"),
      supabase.from("products").select("id, name, sku, barcode, track_imei, product_type").eq("business_id", business.id).in("product_type", ["standard", "variant"]).order("name"),
    ])
    if (adjRes.error || locationRes.error || productRes.error) toast.error(adjRes.error?.message ?? locationRes.error?.message ?? productRes.error?.message ?? "Could not load adjustments")
    setRows((adjRes.data ?? []).map((row) => ({ ...row, value: Number(row.value) })))
    setLocationList(stockLocations(locationRes.data ?? []))
    setLocations(Object.fromEntries((locationRes.data ?? []).map((row) => [row.id, row.name])))
    setProducts((productRes.data ?? []).map((row) => ({ id: row.id, name: row.name, sku: row.sku, barcode: row.barcode, track_imei: Boolean(row.track_imei) })))
    setReady(true)
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const visible = rows.filter((row) => (filter === "all" || row.status === filter) && (locationId === "all" || row.location_id === locationId))

  const columns = useMemo<ColumnDef<DataTableFeatures, AdjustmentRow>[]>(
    () => [
      { accessorKey: "number", header: ({ column }) => <DataTableColumnHeader column={column} title="Number" />, filterFn: "includesString" },
      { id: "location", header: ({ column }) => <DataTableColumnHeader column={column} title="Location" />, cell: ({ row }) => locations[row.original.location_id] ?? "Location" },
      { accessorKey: "adj_type", header: ({ column }) => <DataTableColumnHeader column={column} title="Type" />, cell: ({ row }) => adjustmentTypes[row.original.adj_type] ?? row.original.adj_type },
      { accessorKey: "reason", header: ({ column }) => <DataTableColumnHeader column={column} title="Reason" />, cell: ({ row }) => row.original.reason || "—" },
      { accessorKey: "item_count", header: ({ column }) => <DataTableColumnHeader column={column} title="Items" /> },
      { accessorKey: "status", header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      { accessorKey: "created_at", header: ({ column }) => <DataTableColumnHeader column={column} title="Date" />, cell: ({ row }) => formatInZone(row.original.created_at, business.timezone) },
      { accessorKey: "value", header: ({ column }) => <DataTableColumnHeader column={column} title="Value" />, cell: ({ row }) => money(row.original.value, business.currency) },
      {
        id: "post",
        header: () => <span className="sr-only">Open</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-2">
            {row.original.status === "draft" ? (
              <div onClick={(event) => event.stopPropagation()}>
                <Button size="sm" variant="outline" disabled={!canManage} onClick={() => void postAdjustment(row.original)}>
                  Post
                </Button>
              </div>
            ) : null}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </div>
        ),
      },
    ],
    [business.currency, business.timezone, canManage, load, locations, supabase],
  )

  async function postAdjustment(row: AdjustmentRow) {
    try {
      await callRpc(supabase, "post_stock_adjustment", { p_adjustment_id: row.id })
      toast.success("Adjustment posted.")
      await load()
      setViewVersion((current) => current + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not post the adjustment")
    }
  }

  async function save(post: boolean) {
    const product = products.find((row) => row.id === form.productId)
    const amount = Number(form.quantity)
    if (!form.locationId || !product || !Number.isFinite(amount) || amount <= 0) {
      toast.error("Choose a location, product, and quantity.")
      return
    }
    const signed = (form.direction === "remove" ? -1 : 1) * amount
    const imeis = parseImeis(form.imeis)
    if (product.track_imei && imeis.length !== amount) {
      toast.error("Enter one IMEI for each unit.")
      return
    }
    setPending(true)
    try {
      const id = await callRpc<string>(supabase, "create_stock_adjustment", {
        p_business_id: business.id,
        p_location_id: form.locationId,
        p_adj_type: form.adjType,
        p_reason: form.reason,
        p_lines: [{ product_id: product.id, quantity: signed, imeis }],
      })
      if (post) await callRpc(supabase, "post_stock_adjustment", { p_adjustment_id: id })
      toast.success(post ? "Adjustment posted." : "Adjustment saved as draft.")
      setOpen(false)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the adjustment")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filter} items={{ all: "All", draft: "Draft", posted: "Posted" }} onValueChange={(value) => setFilter(value ?? "all")}>
          <SelectTrigger size="sm" className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="posted">Posted</SelectItem>
          </SelectContent>
        </Select>
        <Select value={locationId} items={{ all: "All locations", ...Object.fromEntries(locationList.map((location) => [location.id, location.name])) }} onValueChange={(value) => setLocationId(value ?? "all")}>
          <SelectTrigger size="sm" className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All locations</SelectItem>
            {locationList.map((location) => (
              <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button className="ml-auto" disabled={!canManage} onClick={() => setOpen(true)}>New adjustment</Button>
      </div>
      {ready ? (
        <>
          <DataTable
            columns={columns}
            data={visible}
            filterColumn="number"
            filterPlaceholder="Search adjustment number"
            empty="No adjustments yet."
            getRowId={(row) => row.id}
            onRowClick={(row) => setViewing(row)}
            isRowSelected={(row) => row.id === viewing?.id}
          />
          <AdjustmentSheet
            business={business}
            supabase={supabase}
            adjustment={viewing}
            locations={locations}
            canManage={canManage}
            version={viewVersion}
            onOpenChange={(next) => {
              if (!next) setViewing(null)
            }}
            onPost={(row) => void postAdjustment(row)}
          />
        </>
      ) : (
        <TableSkeleton />
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New adjustment</DialogTitle>
            <DialogDescription>Save a draft or post the stock change now.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="adj-location">Location</Label>
              <Select value={form.locationId} items={Object.fromEntries(locationList.map((location) => [location.id, location.name]))} onValueChange={(value) => setForm({ ...form, locationId: value ?? "" })}>
                <SelectTrigger id="adj-location" className="w-full"><SelectValue placeholder="Location" /></SelectTrigger>
                <SelectContent>
                  {locationList.map((location) => (
                    <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="adj-type">Type</Label>
              <Select value={form.adjType} items={{ correction: "Correction", wastage: "Wastage", damaged: "Damaged", count: "Count" }} onValueChange={(value) => setForm({ ...form, adjType: value ?? "correction" })}>
                <SelectTrigger id="adj-type" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="correction">Correction</SelectItem>
                  <SelectItem value="wastage">Wastage</SelectItem>
                  <SelectItem value="damaged">Damaged</SelectItem>
                  <SelectItem value="count">Count</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="adj-direction">Direction</Label>
              <Select value={form.direction} items={{ remove: "Take off stock", add: "Add to stock" }} onValueChange={(value) => setForm({ ...form, direction: value ?? "remove" })}>
                <SelectTrigger id="adj-direction" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="remove">Take off stock</SelectItem>
                  <SelectItem value="add">Add to stock</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="adj-reason">Reason</Label>
              <Input id="adj-reason" value={form.reason} onValueChange={(value) => setForm({ ...form, reason: value })} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="adj-product">Product</Label>
              <InventoryProductPicker
                id="adj-product"
                value={form.productId}
                products={products}
                onValueChange={(value) => setForm({ ...form, productId: value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="adj-qty">Quantity</Label>
              <Input id="adj-qty" type="number" value={form.quantity} onValueChange={(value) => setForm({ ...form, quantity: value })} />
            </div>
            {products.find((product) => product.id === form.productId)?.track_imei ? (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="adj-imei">IMEI numbers</Label>
                <Textarea id="adj-imei" value={form.imeis} onChange={(event) => setForm({ ...form, imeis: event.target.value })} placeholder="One IMEI per unit" />
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => void save(false)}>Save draft</Button>
            <Button disabled={pending} onClick={() => void save(true)}>Post</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
