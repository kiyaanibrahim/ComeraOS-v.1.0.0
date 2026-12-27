"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { ImageIcon, MoreHorizontal } from "lucide-react"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { AdjustStockDialog } from "@/components/inventory/adjust-stock-dialog"
import { EditProductSheet } from "@/components/inventory/edit-product-sheet"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { TableSkeleton } from "@/components/ui/skeleton"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { money, quantity } from "@/lib/flow/format"
import { formatInZone } from "@/lib/zoned-time"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import type { InventoryCatalog } from "@/lib/desk-load"
import { signProductImageUrls } from "@/lib/storage"

type Balance = {
  product_id: string
  location_id: string
  quantity: number
}

type StockRow = {
  id: string
  product: string
  sku: string
  image: string | null
  location: string
  locationId: string | null
  productId: string
  onHand: number
  reorder: number
  cost: number
  price: number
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

function namesFromCatalog(catalog: InventoryCatalog) {
  return Object.fromEntries(
    catalog.products.map((product) => [
      product.id,
      {
        sku: product.sku,
        name: product.name,
        cost: Number(product.cost),
        price: Number(product.price),
        reorder: Number(product.reorder_level),
        image: null as string | null,
      },
    ]),
  )
}

export function InventoryDesk({
  businessKey,
  initial = null,
}: {
  businessKey: string
  initial?: InventoryCatalog | null
}) {
  return (
    <FlowFrame
      businessKey={businessKey}
      title="Inventory"
      description="Stock posted when a shipment is delivered. A store sells the in-stock products from its warehouse."
    >
      {({ business, supabase }) => <Stock business={business} supabase={supabase} initial={initial} />}
    </FlowFrame>
  )
}

function Stock({
  business,
  supabase,
  initial,
}: {
  business: BusinessRecord
  supabase: FlowClient
  initial: InventoryCatalog | null
}) {
  const canManage = useCanManage(supabase, business.id)
  const [balances, setBalances] = useState<Balance[]>(initial?.balances ?? [])
  const [movements, setMovements] = useState<Movement[]>(initial?.movements ?? [])
  const [names, setNames] = useState<Record<string, { sku: string; name: string; cost: number; price: number; reorder: number; image: string | null }>>(
    initial ? namesFromCatalog(initial) : {},
  )
  const [locations, setLocations] = useState<Record<string, string>>(
    Object.fromEntries((initial?.locations ?? []).map((location) => [location.id, location.name])),
  )
  const [locationList, setLocationList] = useState<{ id: string; name: string; kind: string }[]>(initial?.locations ?? [])
  const [warehouseId, setWarehouseId] = useState("all")
  const [products, setProducts] = useState<{ id: string; name: string }[]>(
    (initial?.products ?? []).map((product) => ({ id: product.id, name: product.name })),
  )
  const [imagePaths, setImagePaths] = useState(initial?.imagePaths ?? [])
  const [adjustRow, setAdjustRow] = useState<StockRow | null>(null)
  const [editProductId, setEditProductId] = useState<string | null>(null)
  const [transfer, setTransfer] = useState({ productId: "", fromId: "", toId: "", quantity: "" })
  const [count, setCount] = useState({ productId: "", locationId: "", counted: "" })
  const [ready, setReady] = useState(Boolean(initial))

  const load = useCallback(async () => {
    const [balanceRes, movementRes, productRes, locationRes, imageRes] = await Promise.all([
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
        .select("id, sku, name, cost, price, product_type, reorder_level")
        .eq("business_id", business.id)
        .in("product_type", ["standard", "variant"]),
      supabase.from("locations").select("id, name, kind").eq("business_id", business.id).order("name"),
      supabase.from("product_images").select("product_id, path, is_primary, sort_order").eq("business_id", business.id),
    ])
    const error = balanceRes.error || movementRes.error || productRes.error || locationRes.error || imageRes.error
    if (error) toast.error(error.message)
    const imageByProduct = new Map<string, { path: string; is_primary: boolean; sort_order: number }>()
    for (const image of imageRes.data ?? []) {
      const current = imageByProduct.get(image.product_id)
      if (!current || (image.is_primary && !current.is_primary) || (image.is_primary === current.is_primary && image.sort_order < current.sort_order)) {
        imageByProduct.set(image.product_id, image)
      }
    }
    setBalances(balanceRes.data ?? [])
    setMovements(movementRes.data ?? [])
    setImagePaths(imageRes.data ?? [])
    setNames(
      Object.fromEntries(
        (productRes.data ?? []).map((product) => [
          product.id,
          {
            sku: product.sku,
            name: product.name,
            cost: Number(product.cost),
            price: Number(product.price),
            reorder: Number(product.reorder_level),
            image: null,
          },
        ]),
      ),
    )
    setLocations(Object.fromEntries((locationRes.data ?? []).map((location) => [location.id, location.name])))
    setLocationList((locationRes.data ?? []) as { id: string; name: string; kind: string }[])
    setProducts((productRes.data ?? []).map((product) => ({ id: product.id, name: product.name })))
    setReady(true)
  }, [business.id, supabase])

  useEffect(() => {
    if (initial) return
    void load()
  }, [initial, load])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    const imageByProduct = new Map<string, { path: string; is_primary: boolean; sort_order: number }>()
    for (const image of imagePaths) {
      const current = imageByProduct.get(image.product_id)
      if (!current || (image.is_primary && !current.is_primary) || (image.is_primary === current.is_primary && image.sort_order < current.sort_order)) {
        imageByProduct.set(image.product_id, image)
      }
    }
    void signProductImageUrls(
      supabase,
      [...imageByProduct.values()].map((image) => image.path),
    )
      .then((signed) => {
        if (cancelled) return
        setNames((current) =>
          Object.fromEntries(
            Object.entries(current).map(([id, product]) => [
              id,
              {
                ...product,
                image: imageByProduct.has(id) ? signed.get(imageByProduct.get(id)!.path) ?? null : null,
              },
            ]),
          ),
        )
      })
      .catch((signError) => {
        if (!cancelled) toast.error(signError instanceof Error ? signError.message : "Could not load product images.")
      })
    return () => {
      cancelled = true
    }
  }, [imagePaths, ready, supabase])

  const warehouses = useMemo(
    () => locationList.filter((location) => location.kind === "warehouse"),
    [locationList],
  )
  const balanceRows = useMemo(() => {
    const scoped = warehouseId === "all" ? balances : balances.filter((row) => row.location_id === warehouseId)
    if (warehouseId === "all") {
      const totals = new Map<string, number>()
      for (const row of scoped) {
        totals.set(row.product_id, (totals.get(row.product_id) ?? 0) + Number(row.quantity))
      }
      return [...totals.entries()].map(([productId, onHand]) => ({
        id: productId,
        product: names[productId]?.name ?? "Product",
        sku: names[productId]?.sku ?? "",
        image: names[productId]?.image ?? null,
        location: "All warehouses",
        locationId: null,
        productId,
        onHand,
        reorder: names[productId]?.reorder ?? 0,
        cost: names[productId]?.cost ?? 0,
        price: names[productId]?.price ?? 0,
      }))
    }
    return scoped.map((row) => ({
      id: `${row.product_id}-${row.location_id}`,
      product: names[row.product_id]?.name ?? "Product",
      sku: names[row.product_id]?.sku ?? "",
      image: names[row.product_id]?.image ?? null,
      location: locations[row.location_id] ?? "Location",
      locationId: row.location_id,
      productId: row.product_id,
      onHand: Number(row.quantity),
      reorder: names[row.product_id]?.reorder ?? 0,
      cost: names[row.product_id]?.cost ?? 0,
      price: names[row.product_id]?.price ?? 0,
    }))
  }, [balances, locations, names, warehouseId])
  const movementRows = useMemo(
    () =>
      movements.map((row) => ({
        ...row,
        product: names[row.product_id]?.name ?? "Product",
        detail: row.reference ? `${row.reason} · ${row.reference}` : row.reason,
        when: formatInZone(row.created_at, business.timezone),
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
          <div className="flex items-center gap-3">
            {row.original.image ? (
              <div
                className="size-10 shrink-0 rounded-md border bg-cover bg-center"
                style={{ backgroundImage: `url(${row.original.image})` }}
                role="img"
                aria-label=""
              />
            ) : (
              <div className="grid size-10 shrink-0 place-items-center rounded-md border bg-muted text-muted-foreground">
                <ImageIcon className="size-4" />
              </div>
            )}
            <div>
              {row.original.product}
              <div className="text-muted-foreground">{row.original.sku}</div>
            </div>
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
      {
        accessorKey: "price",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Selling price" />,
        cell: ({ row }) => money(row.original.price, business.currency),
      },
      {
        id: "actions",
        enableSorting: false,
        enableHiding: false,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${row.original.product}`} />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!canManage} onClick={() => setAdjustRow(row.original)}>
                Adjust stock
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!canManage} onClick={() => setEditProductId(row.original.productId)}>
                Edit product
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    [business.currency, canManage],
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
          <CardTitle>On hand</CardTitle>
          <CardDescription>On-hand quantity by warehouse. All warehouses shows one combined total per product.</CardDescription>
        </CardHeader>
        <CardContent>
          {ready ? (
          <DataTable
            columns={balanceColumns}
            data={balanceRows}
            filterColumn="product"
            filterPlaceholder="Search products…"
            empty="Set an opening quantity on a product, or post an adjustment."
            getRowId={(row) => row.id}
            showViewOptions={false}
            toolbar={
              <Select
                value={warehouseId}
                items={{ all: "All warehouses", ...Object.fromEntries(warehouses.map((warehouse) => [warehouse.id, warehouse.name])) }}
                onValueChange={(value) => setWarehouseId(value ?? "all")}
              >
                <SelectTrigger size="sm" className="ml-auto w-48" aria-label="Warehouse">
                  <SelectValue placeholder="All warehouses" />
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="all">All warehouses</SelectItem>
                  {warehouses.map((warehouse) => (
                    <SelectItem key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          />
          ) : (
            <TableSkeleton />
          )}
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
          {ready ? (
            <DataTable columns={movementColumns} data={movementRows} filterColumn="product" filterPlaceholder="Search movements…" empty="No movements yet." getRowId={(row) => row.id} />
          ) : (
            <TableSkeleton rows={5} columns={4} />
          )}
        </CardContent>
      </Card>
      <AdjustStockDialog
        key={adjustRow ? `${adjustRow.productId}:${adjustRow.locationId ?? "all"}` : "closed"}
        open={adjustRow !== null}
        productId={adjustRow?.productId ?? null}
        productName={adjustRow?.product ?? ""}
        locationId={adjustRow?.locationId ?? null}
        warehouses={warehouses}
        balances={balances}
        business={business}
        supabase={supabase}
        onOpenChange={(open) => {
          if (!open) setAdjustRow(null)
        }}
        onSaved={load}
      />
      <EditProductSheet
        key={editProductId ?? "closed"}
        productId={editProductId}
        business={business}
        supabase={supabase}
        onOpenChange={(open) => {
          if (!open) setEditProductId(null)
        }}
        onSaved={load}
      />
    </div>
  )
}
