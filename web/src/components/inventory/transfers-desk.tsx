"use client"

import { useSearchParams } from "next/navigation"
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
import { InventoryProductPicker } from "@/components/inventory/product-picker"
import { TransferSheet } from "@/components/inventory/transfer-sheet"
import { parseImeis } from "@/lib/imei"
import { stockLocations } from "@/lib/locations"
import { formatInZone } from "@/lib/zoned-time"

type TransferRow = {
  id: string
  number: string
  from_location_id: string
  to_location_id: string
  status: string
  requested_cost: number
  requested_at: string
  received_at: string | null
}

export function TransfersDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame businessKey={businessKey} title="Transfers" description="Request stock from one location and receive it at another.">
      {({ business, supabase }) => <Transfers business={business} businessKey={businessKey} supabase={supabase} />}
    </FlowFrame>
  )
}

function Transfers({ business, businessKey, supabase }: { business: BusinessRecord; businessKey: string; supabase: FlowClient }) {
  const canManage = useCanManage(supabase, business.id)
  const receiveOnly = useSearchParams().get("receive") === "1"
  const [rows, setRows] = useState<TransferRow[]>([])
  const [locations, setLocations] = useState<Record<string, string>>({})
  const [locationList, setLocationList] = useState<{ id: string; name: string }[]>([])
  const [products, setProducts] = useState<{ id: string; name: string; sku: string; barcode: string | null; track_imei: boolean }[]>([])
  const [locationId, setLocationId] = useState("all")
  const [ready, setReady] = useState(false)
  const [creating, setCreating] = useState(false)
  const [receiving, setReceiving] = useState<TransferRow | null>(null)
  const [viewing, setViewing] = useState<TransferRow | null>(null)
  const [viewVersion, setViewVersion] = useState(0)
  const [receiveQty, setReceiveQty] = useState<Record<string, string>>({})
  const [receiveImeis, setReceiveImeis] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [form, setForm] = useState({ fromId: "", toId: "", productId: "", quantity: "", imeis: "" })

  const load = useCallback(async () => {
    const [transferRes, locationRes, productRes] = await Promise.all([
      supabase.from("stock_transfers").select("id, number, from_location_id, to_location_id, status, requested_cost, requested_at, received_at").eq("business_id", business.id).order("requested_at", { ascending: false }),
      supabase.from("locations").select("id, name, kind, parent_store_id").eq("business_id", business.id).order("name"),
      supabase.from("products").select("id, name, sku, barcode, track_imei, product_type").eq("business_id", business.id).in("product_type", ["standard", "variant"]).order("name"),
    ])
    if (transferRes.error || locationRes.error || productRes.error) toast.error(transferRes.error?.message ?? locationRes.error?.message ?? productRes.error?.message ?? "Could not load transfers")
    setRows((transferRes.data ?? []).map((row) => ({ ...row, requested_cost: Number(row.requested_cost) })))
    setLocationList(stockLocations(locationRes.data ?? []))
    setLocations(Object.fromEntries((locationRes.data ?? []).map((row) => [row.id, row.name])))
    setProducts((productRes.data ?? []).map((row) => ({ id: row.id, name: row.name, sku: row.sku, barcode: row.barcode, track_imei: Boolean(row.track_imei) })))
    setReady(true)
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const visible = rows.filter((row) => {
    if (receiveOnly && !["requested", "partly_received"].includes(row.status)) return false
    if (locationId === "all") return true
    return row.from_location_id === locationId || row.to_location_id === locationId
  })

  const columns = useMemo<ColumnDef<DataTableFeatures, TransferRow>[]>(
    () => [
      { accessorKey: "number", header: ({ column }) => <DataTableColumnHeader column={column} title="Number" />, filterFn: "includesString" },
      { id: "from", header: ({ column }) => <DataTableColumnHeader column={column} title="Goods from" />, cell: ({ row }) => locations[row.original.from_location_id] ?? "Location" },
      { id: "to", header: ({ column }) => <DataTableColumnHeader column={column} title="Goods to" />, cell: ({ row }) => locations[row.original.to_location_id] ?? "Location" },
      { accessorKey: "status", header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      { accessorKey: "requested_cost", header: ({ column }) => <DataTableColumnHeader column={column} title="Requested cost" />, cell: ({ row }) => money(row.original.requested_cost, business.currency) },
      { accessorKey: "requested_at", header: ({ column }) => <DataTableColumnHeader column={column} title="Requested" />, cell: ({ row }) => formatInZone(row.original.requested_at, business.timezone) },
      { accessorKey: "received_at", header: ({ column }) => <DataTableColumnHeader column={column} title="Received" />, cell: ({ row }) => (row.original.received_at ? formatInZone(row.original.received_at, business.timezone) : "—") },
      {
        id: "actions",
        header: () => <span className="sr-only">Open</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-2">
            <div className="flex gap-2" onClick={(event) => event.stopPropagation()}>
              {["requested", "partly_received"].includes(row.original.status) ? (
                <Button size="sm" variant="outline" disabled={!canManage} onClick={() => void openReceive(row.original)}>
                  Receive
                </Button>
              ) : null}
              {row.original.status === "requested" ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canManage}
                  onClick={() => void cancelTransfer(row.original)}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </div>
        ),
      },
    ],
    [business.currency, business.timezone, canManage, load, locations, supabase],
  )

  async function openReceive(row: TransferRow) {
    const lineRes = await supabase.from("stock_transfer_lines").select("product_id, requested_qty, received_qty, imeis").eq("transfer_id", row.id)
    if (lineRes.error) {
      toast.error(lineRes.error.message)
      return
    }
    setReceiveQty(Object.fromEntries((lineRes.data ?? []).map((line) => [line.product_id, String(Number(line.requested_qty) - Number(line.received_qty))])))
    setReceiveImeis(Object.fromEntries((lineRes.data ?? []).map((line) => [line.product_id, (line.imeis ?? []).join("\n")])))
    setReceiving(row)
  }

  async function createTransfer() {
    const product = products.find((row) => row.id === form.productId)
    const quantity = Number(form.quantity)
    if (!form.fromId || !form.toId || !product || !Number.isFinite(quantity) || quantity <= 0) {
      toast.error("Choose locations, a product, and a quantity.")
      return
    }
    const imeis = parseImeis(form.imeis)
    if (product.track_imei && imeis.length !== quantity) {
      toast.error("Enter one IMEI for each unit.")
      return
    }
    setPending(true)
    try {
      await callRpc(supabase, "create_stock_transfer", {
        p_business_id: business.id,
        p_from_location_id: form.fromId,
        p_to_location_id: form.toId,
        p_lines: [{ product_id: product.id, quantity, imeis }],
      })
      toast.success("Transfer requested.")
      setCreating(false)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not request the transfer")
    } finally {
      setPending(false)
    }
  }

  async function cancelTransfer(row: TransferRow) {
    try {
      await callRpc(supabase, "cancel_stock_transfer", { p_transfer_id: row.id })
      await load()
      setViewVersion((current) => current + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not cancel the transfer")
    }
  }

  async function receiveTransfer() {
    if (!receiving) return
    setPending(true)
    try {
      await callRpc(supabase, "receive_stock_transfer", {
        p_transfer_id: receiving.id,
        p_lines: Object.entries(receiveQty).map(([productId, quantity]) => ({
          product_id: productId,
          quantity: Number(quantity),
          imeis: parseImeis(receiveImeis[productId] ?? ""),
        })),
      })
      toast.success("Transfer received.")
      setReceiving(null)
      await load()
      setViewVersion((current) => current + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not receive the transfer")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={locationId} items={{ all: "All locations", ...Object.fromEntries(locationList.map((location) => [location.id, location.name])) }} onValueChange={(value) => setLocationId(value ?? "all")}>
          <SelectTrigger size="sm" className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All locations</SelectItem>
            {locationList.map((location) => (
              <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button className="ml-auto" disabled={!canManage} onClick={() => setCreating(true)}>New transfer request</Button>
      </div>
      {ready ? (
        <>
        <DataTable
          columns={columns}
          data={visible}
          filterColumn="number"
          filterPlaceholder="Search transfer number"
          empty="No transfers yet."
          getRowId={(row) => row.id}
          onRowClick={(row) => setViewing(row)}
          isRowSelected={(row) => row.id === viewing?.id}
        />
      <TransferSheet
        business={business}
        businessKey={businessKey}
        supabase={supabase}
        transfer={viewing}
        locations={locations}
        canManage={canManage}
        version={viewVersion}
        onOpenChange={(open) => {
          if (!open) setViewing(null)
        }}
        onReceive={(row) => void openReceive(row)}
        onCancel={(row) => void cancelTransfer(row)}
      />
        </>
      ) : (
        <TableSkeleton />
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New transfer request</DialogTitle>
            <DialogDescription>Stock stays at the source until the destination receives it.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="tr-from">Goods from</Label>
              <Select value={form.fromId} items={Object.fromEntries(locationList.map((location) => [location.id, location.name]))} onValueChange={(value) => setForm({ ...form, fromId: value ?? "" })}>
                <SelectTrigger id="tr-from" className="w-full"><SelectValue placeholder="Goods from" /></SelectTrigger>
                <SelectContent>
                  {locationList.map((location) => (
                    <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tr-to">Goods to</Label>
              <Select value={form.toId} items={Object.fromEntries(locationList.map((location) => [location.id, location.name]))} onValueChange={(value) => setForm({ ...form, toId: value ?? "" })}>
                <SelectTrigger id="tr-to" className="w-full"><SelectValue placeholder="Goods to" /></SelectTrigger>
                <SelectContent>
                  {locationList.map((location) => (
                    <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="tr-product">Product</Label>
              <InventoryProductPicker
                id="tr-product"
                value={form.productId}
                products={products}
                onValueChange={(value) => setForm({ ...form, productId: value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tr-qty">Quantity</Label>
              <Input id="tr-qty" type="number" value={form.quantity} onValueChange={(value) => setForm({ ...form, quantity: value })} />
            </div>
            {products.find((product) => product.id === form.productId)?.track_imei ? (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="tr-imei">IMEI numbers</Label>
                <Textarea id="tr-imei" value={form.imeis} onChange={(event) => setForm({ ...form, imeis: event.target.value })} placeholder="One IMEI per unit" />
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button disabled={pending} onClick={() => void createTransfer()}>Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={receiving !== null} onOpenChange={(open) => { if (!open) setReceiving(null) }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Receive {receiving?.number}</DialogTitle>
            <DialogDescription>Enter the quantity that arrived. A partial receive leaves the transfer open.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            {Object.keys(receiveQty).map((productId) => (
              <div key={productId} className="grid gap-2">
                <div className="text-sm">{products.find((product) => product.id === productId)?.name ?? "Product"}</div>
                <Input type="number" value={receiveQty[productId]} onValueChange={(value) => setReceiveQty({ ...receiveQty, [productId]: value })} />
                {products.find((product) => product.id === productId)?.track_imei ? (
                  <Textarea value={receiveImeis[productId] ?? ""} onChange={(event) => setReceiveImeis({ ...receiveImeis, [productId]: event.target.value })} placeholder="IMEIs received" />
                ) : null}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiving(null)}>Cancel</Button>
            <Button disabled={pending} onClick={() => void receiveTransfer()}>Receive</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
