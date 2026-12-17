"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { FlowFrame } from "@/components/flow/flow-frame"
import { FinanceSelect } from "@/components/financials/finance-shell"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { money, quantity } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type Balance = {
  product_id: string
  location_id: string
  quantity: number
}

type Movement = {
  id: string
  product_id: string
  location_id: string
  quantity: number
  reason: string
  reference: string | null
  created_at: string
}

export function InventoryDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame
      businessKey={businessKey}
      title="Inventory"
      description="Stock posted when a shipment is delivered. A store sells the in-stock products from its warehouse."
    >
      {({ business, supabase }) => <Stock business={business} supabase={supabase} />}
    </FlowFrame>
  )
}

function Stock({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const canManage = useCanManage(supabase, business.id)
  const [balances, setBalances] = useState<Balance[]>([])
  const [movements, setMovements] = useState<Movement[]>([])
  const [names, setNames] = useState<Record<string, { sku: string; name: string; cost: number; reorder: number }>>({})
  const [locations, setLocations] = useState<Record<string, string>>({})
  const [locationList, setLocationList] = useState<{ id: string; name: string }[]>([])
  const [products, setProducts] = useState<{ id: string; name: string }[]>([])
  const [adjust, setAdjust] = useState({ productId: "", locationId: "", quantity: "", reason: "correction" })
  const [transfer, setTransfer] = useState({ productId: "", fromId: "", toId: "", quantity: "" })
  const [count, setCount] = useState({ productId: "", locationId: "", counted: "" })

  const load = useCallback(async () => {
    const [balanceRes, movementRes, productRes, locationRes] = await Promise.all([
      supabase
        .from("inventory_balances")
        .select("product_id, location_id, quantity")
        .eq("business_id", business.id),
      supabase
        .from("inventory_movements")
        .select("id, product_id, location_id, quantity, reason, reference, created_at")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("products")
        .select("id, sku, name, cost, product_type, reorder_level")
        .eq("business_id", business.id)
        .in("product_type", ["standard", "variant"]),
      supabase.from("locations").select("id, name").eq("business_id", business.id),
    ])
    const error = balanceRes.error || movementRes.error || productRes.error || locationRes.error
    if (error) toast.error(error.message)
    setBalances(balanceRes.data ?? [])
    setMovements(movementRes.data ?? [])
    setNames(
      Object.fromEntries(
        (productRes.data ?? []).map((product) => [
          product.id,
          { sku: product.sku, name: product.name, cost: Number(product.cost), reorder: Number(product.reorder_level) },
        ]),
      ),
    )
    setLocations(Object.fromEntries((locationRes.data ?? []).map((location) => [location.id, location.name])))
    setLocationList((locationRes.data ?? []) as { id: string; name: string }[])
    setProducts((productRes.data ?? []).map((product) => ({ id: product.id, name: product.name })))
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const balanceRows = useMemo(
    () =>
      balances.map((row) => ({
        id: `${row.product_id}-${row.location_id}`,
        product: names[row.product_id]?.name ?? "Product",
        sku: names[row.product_id]?.sku ?? "",
        location: locations[row.location_id] ?? "Location",
        productId: row.product_id,
        onHand: Number(row.quantity),
        reorder: names[row.product_id]?.reorder ?? 0,
        cost: names[row.product_id]?.cost ?? 0,
      })),
    [balances, locations, names],
  )
  const movementRows = useMemo(
    () =>
      movements.map((row) => ({
        ...row,
        product: names[row.product_id]?.name ?? "Product",
        detail: row.reference ? `${row.reason} · ${row.reference}` : row.reason,
        when: new Date(row.created_at).toLocaleString(),
      })),
    [movements, names],
  )
  const balanceColumns = useMemo<ColumnDef<DataTableFeatures, (typeof balanceRows)[number]>[]>(
    () => [
      {
        accessorKey: "product",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
        filterFn: "includesString",
        cell: ({ row }) => (
          <div>
            {row.original.product}
            <div className="text-muted-foreground">{row.original.sku}</div>
          </div>
        ),
      },
      {
        accessorKey: "location",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Location" />,
      },
      {
        accessorKey: "onHand",
        header: ({ column }) => <DataTableColumnHeader column={column} title="On hand" />,
        cell: ({ row }) => (
          <span>
            {quantity(row.original.onHand)}
            {row.original.onHand <= row.original.reorder ? " · Low" : ""}
          </span>
        ),
      },
      {
        accessorKey: "cost",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Cost price" />,
        cell: ({ row }) => money(row.original.cost, business.currency),
      },
    ],
    [business.currency],
  )
  const movementColumns = useMemo<ColumnDef<DataTableFeatures, (typeof movementRows)[number]>[]>(
    () => [
      {
        accessorKey: "when",
        header: ({ column }) => <DataTableColumnHeader column={column} title="When" />,
      },
      {
        accessorKey: "product",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
        filterFn: "includesString",
      },
      {
        accessorKey: "detail",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Reason" />,
      },
      {
        accessorKey: "quantity",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Quantity" />,
        cell: ({ row }) => quantity(Number(row.original.quantity)),
      },
    ],
    [],
  )

  async function saveAdjust() {
    try {
      await callRpc(supabase, "adjust_inventory", {
        p_business_id: business.id,
        p_product_id: adjust.productId,
        p_location_id: adjust.locationId,
        p_quantity: Number(adjust.quantity),
        p_reason: adjust.reason,
      })
      setAdjust({ productId: "", locationId: "", quantity: "", reason: "correction" })
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not adjust stock")
    }
  }

  async function saveTransfer() {
    try {
      await callRpc(supabase, "transfer_inventory", {
        p_business_id: business.id,
        p_product_id: transfer.productId,
        p_from_location_id: transfer.fromId,
        p_to_location_id: transfer.toId,
        p_quantity: Number(transfer.quantity),
      })
      setTransfer({ productId: "", fromId: "", toId: "", quantity: "" })
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not transfer stock")
    }
  }

  async function saveCount() {
    const onHand = balances.find((row) => row.product_id === count.productId && row.location_id === count.locationId)?.quantity ?? 0
    const difference = Number(count.counted) - Number(onHand)
    if (!Number.isFinite(difference) || difference === 0) {
      toast.error("The count matches what is already on hand.")
      return
    }
    try {
      await callRpc(supabase, "adjust_inventory", {
        p_business_id: business.id,
        p_product_id: count.productId,
        p_location_id: count.locationId,
        p_quantity: difference,
        p_reason: "count",
      })
      setCount({ productId: "", locationId: "", counted: "" })
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not post the count")
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Stock adjustment</CardTitle>
          <CardDescription>Post wastage, damage, or a correction. This is not a purchase.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <FinanceSelect
            value={adjust.reason}
            onValueChange={(value) => setAdjust({ ...adjust, reason: value })}
            items={{ correction: "Correction", wastage: "Wastage", damaged: "Damaged" }}
          />
          <FinanceSelect
            value={adjust.productId || "none"}
            onValueChange={(value) => setAdjust({ ...adjust, productId: value === "none" ? "" : value })}
            items={{ none: "Product", ...Object.fromEntries(products.map((product) => [product.id, product.name])) }}
          />
          <FinanceSelect
            value={adjust.locationId || "none"}
            onValueChange={(value) => setAdjust({ ...adjust, locationId: value === "none" ? "" : value })}
            items={{ none: "Location", ...Object.fromEntries(locationList.map((location) => [location.id, location.name])) }}
          />
          <Input className="w-28" type="number" placeholder="Qty" value={adjust.quantity} onValueChange={(value) => setAdjust({ ...adjust, quantity: value })} />
          <Button variant="outline" disabled={!canManage} onClick={() => void saveAdjust()}>
            Post
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>On hand</CardTitle>
          <CardDescription>On-hand quantity by location. Point of Sale shows products in stock at the store’s warehouse.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable columns={balanceColumns} data={balanceRows} filterColumn="product" filterPlaceholder="Search products…" empty="Set an opening quantity on a product, or post an adjustment." getRowId={(row) => row.id} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Transfer</CardTitle>
          <CardDescription>Move a quantity from one location to another.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <FinanceSelect
            value={transfer.productId || "none"}
            onValueChange={(value) => setTransfer({ ...transfer, productId: value === "none" ? "" : value })}
            items={{ none: "Product", ...Object.fromEntries(products.map((product) => [product.id, product.name])) }}
          />
          <FinanceSelect
            value={transfer.fromId || "none"}
            onValueChange={(value) => setTransfer({ ...transfer, fromId: value === "none" ? "" : value })}
            items={{ none: "From", ...Object.fromEntries(locationList.map((location) => [location.id, location.name])) }}
          />
          <FinanceSelect
            value={transfer.toId || "none"}
            onValueChange={(value) => setTransfer({ ...transfer, toId: value === "none" ? "" : value })}
            items={{ none: "To", ...Object.fromEntries(locationList.map((location) => [location.id, location.name])) }}
          />
          <Input className="w-28" type="number" placeholder="Qty" value={transfer.quantity} onValueChange={(value) => setTransfer({ ...transfer, quantity: value })} />
          <Button variant="outline" disabled={!canManage} onClick={() => void saveTransfer()}>
            Move
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Shelf count</CardTitle>
          <CardDescription>Enter what is on the shelf. The difference posts as a count.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <FinanceSelect
            value={count.productId || "none"}
            onValueChange={(value) => setCount({ ...count, productId: value === "none" ? "" : value })}
            items={{ none: "Product", ...Object.fromEntries(products.map((product) => [product.id, product.name])) }}
          />
          <FinanceSelect
            value={count.locationId || "none"}
            onValueChange={(value) => setCount({ ...count, locationId: value === "none" ? "" : value })}
            items={{ none: "Location", ...Object.fromEntries(locationList.map((location) => [location.id, location.name])) }}
          />
          <Input className="w-28" type="number" placeholder="Counted" value={count.counted} onValueChange={(value) => setCount({ ...count, counted: value })} />
          <Button variant="outline" disabled={!canManage} onClick={() => void saveCount()}>
            Post count
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Movements</CardTitle>
          <CardDescription>Receipts increase stock. POS sales decrease it.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable columns={movementColumns} data={movementRows} filterColumn="product" filterPlaceholder="Search movements…" empty="No movements yet." getRowId={(row) => row.id} />
        </CardContent>
      </Card>
    </div>
  )
}
