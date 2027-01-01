"use client"

import Link from "next/link"
import { useDeskPathname } from "@/components/preview/preview-mode"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import { ChevronRight, ImageIcon, MoreHorizontal } from "lucide-react"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { AdjustStockDialog } from "@/components/inventory/adjust-stock-dialog"
import { StockSheet } from "@/components/inventory/stock-sheet"
import { InventoryProductPicker } from "@/components/inventory/product-picker"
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
import { Textarea } from "@/components/ui/textarea"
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
import { deskHref } from "@/lib/desk-path"
import { money, quantity } from "@/lib/flow/format"
import { formatInZone } from "@/lib/zoned-time"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import type { InventoryCatalog } from "@/lib/desk-load"
import { parseImeis } from "@/lib/imei"
import { capabilitiesFor } from "@/lib/retail-category"
import { includesCode, scanCode } from "@/lib/scan"
import { stockLocations } from "@/lib/locations"
import { signProductImageUrls } from "@/lib/storage"

type Balance = {
  product_id: string
  location_id: string
  quantity: number
  updated_at?: string
}

type StockRow = {
  id: string
  product: string
  sku: string
  barcode: string | null
  image: string | null
  location: string
  locationId: string | null
  productId: string
  onHand: number
  reorder: number
  cost: number
  price: number
  companyCount: number
  daysLeft: string
  lastUpdated: string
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
        barcode: product.barcode,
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
  const pathname = useDeskPathname()
  return (
    <FlowFrame
      businessKey={businessKey}
      title="Stock"
      description="On-hand quantity by location."
      aside={
        <div className="flex flex-wrap gap-2">
          <Button nativeButton={false} variant="outline" render={<Link href={deskHref(`/app/${businessKey}/inventory/transfers`, pathname)} />}>
            Transfer stock
          </Button>
          <Button nativeButton={false} render={<Link href={deskHref(`/app/${businessKey}/inventory/transfers?receive=1`, pathname)} />}>
            Receive stock
          </Button>
        </div>
      }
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
  const [names, setNames] = useState<Record<string, { sku: string; barcode: string | null; name: string; cost: number; price: number; reorder: number; image: string | null }>>(
    initial ? namesFromCatalog(initial) : {},
  )
  const [locations, setLocations] = useState<Record<string, string>>(
    Object.fromEntries((initial?.locations ?? []).map((location) => [location.id, location.name])),
  )
  const [locationList, setLocationList] = useState<{ id: string; name: string; kind: string; parent_store_id?: string | null }[]>(initial?.locations ?? [])
  const [warehouseId, setWarehouseId] = useState("all")
  const [stockFilter, setStockFilter] = useState<"all" | "low">("all")
  const [sales, setSales] = useState<{ product_id: string; quantity: number }[]>(initial?.sales ?? [])
  const [products, setProducts] = useState<{ id: string; name: string; sku: string; barcode: string | null; track_imei: boolean }[]>(
    (initial?.products ?? []).map((product) => ({ id: product.id, name: product.name, sku: product.sku, barcode: product.barcode, track_imei: Boolean(product.track_imei) })),
  )
  const [imagePaths, setImagePaths] = useState(initial?.imagePaths ?? [])
  const [adjustRow, setAdjustRow] = useState<StockRow | null>(null)
  const [editProductId, setEditProductId] = useState<string | null>(null)
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [panelVersion, setPanelVersion] = useState(0)
  const [imeiRows, setImeiRows] = useState<{ id: string; product_id: string; location_id: string | null; imei: string | null; status: string }[]>(initial?.imeis ?? [])
  const [reconcile, setReconcile] = useState({ productId: "", locationId: "", imeis: "" })
  const [ready, setReady] = useState(Boolean(initial))
  const electronics = capabilitiesFor(business.retail_category).imei

  const load = useCallback(async () => {
    const [balanceRes, movementRes, productRes, locationRes, imageRes, imeiRes, saleRes] = await Promise.all([
      supabase
        .from("inventory_balances")
        .select("product_id, location_id, quantity, updated_at")
        .eq("business_id", business.id),
      supabase
        .from("inventory_movements")
        .select("id, product_id, location_id, quantity, reason, reference, created_at")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("products")
        .select("id, sku, barcode, name, cost, price, product_type, reorder_level, track_imei")
        .eq("business_id", business.id)
        .in("product_type", ["standard", "variant"]),
      supabase.from("locations").select("id, name, kind, parent_store_id").eq("business_id", business.id).order("name"),
      supabase.from("product_images").select("product_id, path, is_primary, sort_order").eq("business_id", business.id),
      electronics
        ? supabase.from("product_imeis").select("id, product_id, location_id, imei, status").eq("business_id", business.id).eq("status", "in_stock")
        : Promise.resolve({ data: [] as typeof imeiRows, error: null }),
      supabase
        .from("order_lines")
        .select("product_id, quantity, orders!inner(status, created_at)")
        .eq("business_id", business.id)
        .eq("orders.status", "completed")
        .gte("orders.created_at", new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString()),
    ])
    const error = balanceRes.error || movementRes.error || productRes.error || locationRes.error || imageRes.error || imeiRes.error || saleRes.error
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
            barcode: product.barcode,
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
    setLocationList(locationRes.data ?? [])
    setProducts((productRes.data ?? []).map((product) => ({ id: product.id, name: product.name, sku: product.sku, barcode: product.barcode, track_imei: Boolean(product.track_imei) })))
    setImeiRows(imeiRes.data ?? [])
    setSales((saleRes.data ?? []).flatMap((row) => (row.product_id ? [{ product_id: row.product_id, quantity: Number(row.quantity) }] : [])))
    setReady(true)
    setPanelVersion((current) => current + 1)
  }, [business.id, electronics, supabase])

  useEffect(() => {
    void load()
  }, [load])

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

  const warehouses = useMemo(() => stockLocations(locationList), [locationList])
  const sold = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of sales) map.set(row.product_id, (map.get(row.product_id) ?? 0) + Number(row.quantity))
    return map
  }, [sales])
  const companyCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of balances) map.set(row.product_id, (map.get(row.product_id) ?? 0) + Number(row.quantity))
    return map
  }, [balances])
  const balanceRows = useMemo(() => {
    const scoped = warehouseId === "all" ? balances : balances.filter((row) => row.location_id === warehouseId)
    const daysLeft = (productId: string, onHand: number) => {
      const daily = (sold.get(productId) ?? 0) / 28
      if (daily <= 0) return "—"
      return `${Math.max(0, Math.round(onHand / daily))} days`
    }
    const rows =
      warehouseId === "all"
        ? [...companyCounts.entries()].map(([productId, onHand]) => {
            const updated = balances
              .filter((row) => row.product_id === productId && row.updated_at)
              .map((row) => row.updated_at as string)
              .sort()
              .at(-1)
            return {
              id: productId,
              product: names[productId]?.name ?? "Product",
              sku: names[productId]?.sku ?? "",
              barcode: names[productId]?.barcode ?? null,
              image: names[productId]?.image ?? null,
              location: "All warehouses",
              locationId: null,
              productId,
              onHand,
              reorder: names[productId]?.reorder ?? 0,
              cost: names[productId]?.cost ?? 0,
              price: names[productId]?.price ?? 0,
              companyCount: onHand,
              daysLeft: daysLeft(productId, onHand),
              lastUpdated: updated ? formatInZone(updated, business.timezone) : "—",
            }
          })
        : scoped.map((row) => ({
            id: `${row.product_id}-${row.location_id}`,
            product: names[row.product_id]?.name ?? "Product",
            sku: names[row.product_id]?.sku ?? "",
            barcode: names[row.product_id]?.barcode ?? null,
            image: names[row.product_id]?.image ?? null,
            location: locations[row.location_id] ?? "Location",
            locationId: row.location_id,
            productId: row.product_id,
            onHand: Number(row.quantity),
            reorder: names[row.product_id]?.reorder ?? 0,
            cost: names[row.product_id]?.cost ?? 0,
            price: names[row.product_id]?.price ?? 0,
            companyCount: companyCounts.get(row.product_id) ?? Number(row.quantity),
            daysLeft: daysLeft(row.product_id, Number(row.quantity)),
            lastUpdated: row.updated_at ? formatInZone(row.updated_at, business.timezone) : "—",
          }))
    return stockFilter === "low" ? rows.filter((row) => row.onHand <= row.reorder) : rows
  }, [balances, business.timezone, companyCounts, locations, names, sold, stockFilter, warehouseId])
  const viewing = balanceRows.find((row) => row.id === viewingId) ?? null
  const viewingBalances = useMemo(
    () =>
      viewing
        ? balances
            .filter((item) => item.product_id === viewing.productId)
            .map((item) => ({ location_id: item.location_id, quantity: Number(item.quantity) }))
        : [],
    [balances, viewing],
  )
  const movementRows = useMemo(
    () =>
      movements.map((row) => ({
        ...row,
        product: names[row.product_id]?.name ?? "Product",
        sku: names[row.product_id]?.sku ?? "",
        barcode: names[row.product_id]?.barcode ?? null,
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
        filterFn: (row, _columnId, value) => {
          const needle = scanCode(String(value ?? ""))
          return row.original.product.toLowerCase().includes(needle) || includesCode(row.original, needle)
        },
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
        accessorKey: "daysLeft",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Days left" />,
      },
      {
        accessorKey: "companyCount",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Company count" />,
        cell: ({ row }) => quantity(row.original.companyCount),
      },
      {
        accessorKey: "cost",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Cost price" />,
        cell: ({ row }) => money(row.original.cost, business.currency),
      },
      {
        accessorKey: "lastUpdated",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Last updated" />,
      },
      {
        id: "actions",
        enableSorting: false,
        enableHiding: false,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1" onClick={(event) => event.stopPropagation()}>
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
                <DropdownMenuItem
                  disabled={!canManage}
                  onClick={() => {
                    setViewingId(row.original.id)
                    setEditProductId(row.original.productId)
                  }}
                >
                  Edit product
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </div>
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
        filterFn: (row, _columnId, value) => {
          const needle = scanCode(String(value ?? ""))
          return row.original.product.toLowerCase().includes(needle) || includesCode(row.original, needle)
        },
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

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>On hand</CardTitle>
          <CardDescription>On-hand quantity by warehouse. All warehouses shows one combined total per product.</CardDescription>
        </CardHeader>
        <CardContent>
          {ready ? (
          <>
          <DataTable
            columns={balanceColumns}
            data={balanceRows}
            filterColumn="product"
            filterPlaceholder="Search name, SKU, or barcode…"
            empty="Set an opening quantity on a product, or post an adjustment."
            getRowId={(row) => row.id}
            showViewOptions={false}
            onRowClick={(row) => setViewingId(row.id)}
            isRowSelected={(row) => row.id === viewingId}
            toolbar={
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Select
                  value={stockFilter}
                  items={{ all: "All", low: "Low stock" }}
                  onValueChange={(value) => setStockFilter(value === "low" ? "low" : "all")}
                >
                  <SelectTrigger size="sm" className="w-32" aria-label="Stock filter">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="low">Low stock</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={warehouseId}
                  items={{ all: "All warehouses", ...Object.fromEntries(warehouses.map((warehouse) => [warehouse.id, warehouse.name])) }}
                  onValueChange={(value) => setWarehouseId(value ?? "all")}
                >
                  <SelectTrigger size="sm" className="w-48" aria-label="Warehouse">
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
              </div>
            }
          />
          <StockSheet
            key={viewing?.id ?? "stock-closed"}
            business={business}
            supabase={supabase}
            row={viewing}
            locations={locations}
            warehouses={warehouses}
            productBalances={viewingBalances}
            sold={viewing ? sold.get(viewing.productId) ?? 0 : 0}
            canManage={canManage}
            version={panelVersion}
            editProductId={editProductId}
            onOpenChange={(open) => {
              if (!open) {
                setViewingId(null)
                setEditProductId(null)
              }
            }}
            onAdjust={(next) => {
              if (!viewing) return
              setAdjustRow({
                ...viewing,
                location: next.location,
                locationId: next.locationId,
                onHand: next.onHand,
              })
            }}
            onEditProductChange={setEditProductId}
            onSaved={load}
          />
          </>
          ) : (
            <TableSkeleton />
          )}
        </CardContent>
      </Card>
      {electronics && products.some((product) => product.track_imei) ? (
      <Card>
        <CardHeader>
          <CardTitle>IMEI stock</CardTitle>
          <CardDescription>In-stock phones and reconcile units that still have no IMEI.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {imeiRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No in-stock IMEI numbers yet.</p>
          ) : (
            <div className="grid gap-1">
              {imeiRows.map((row) => (
                <div key={row.id} className="flex justify-between gap-3 text-sm">
                  <span>{products.find((product) => product.id === row.product_id)?.name ?? "Product"}</span>
                  <span className="tabular-nums text-muted-foreground">{row.imei}</span>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <InventoryProductPicker
              value={reconcile.productId}
              products={products.filter((product) => product.track_imei)}
              onValueChange={(value) => setReconcile({ ...reconcile, productId: value })}
              className="w-full sm:w-72"
            />
            <FinanceSelect
              value={reconcile.locationId || "none"}
              onValueChange={(value) => setReconcile({ ...reconcile, locationId: value === "none" ? "" : value })}
              items={{ none: "Location", ...Object.fromEntries(warehouses.map((location) => [location.id, location.name])) }}
            />
          </div>
          <Textarea
            value={reconcile.imeis}
            onChange={(event) => setReconcile({ ...reconcile, imeis: event.target.value })}
            placeholder="Missing IMEI numbers for current on-hand units"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!canManage}
              onClick={() =>
                void (async () => {
                  try {
                    await callRpc(supabase, "reconcile_imei_stock", {
                      p_business_id: business.id,
                      p_product_id: reconcile.productId,
                      p_location_id: reconcile.locationId,
                      p_imeis: parseImeis(reconcile.imeis),
                    })
                    setReconcile({ productId: "", locationId: "", imeis: "" })
                    await load()
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not assign those IMEI numbers")
                  }
                })()
              }
            >
              Assign missing IMEIs
            </Button>
            <Button
              variant="outline"
              disabled={!canManage}
              onClick={() =>
                void (async () => {
                  try {
                    await callRpc(supabase, "reconcile_imei_stock", {
                      p_business_id: business.id,
                      p_product_id: reconcile.productId,
                      p_location_id: reconcile.locationId,
                      p_trim: true,
                    })
                    await load()
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not trim stock to the IMEI count")
                  }
                })()
              }
            >
              Trim to IMEI count
            </Button>
          </div>
        </CardContent>
      </Card>
      ) : null}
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
    </div>
  )
}
