"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { ImageIcon } from "lucide-react"

import { ConfirmDialog } from "@/components/data-table/confirm-dialog"
import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { EditProductSheet } from "@/components/inventory/edit-product-sheet"
import { FlowFrame } from "@/components/flow/flow-frame"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { ProductCreateView } from "@/components/products/product-create-view"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton, TableSkeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/sonner"
import { margin } from "@/lib/flow/cost"
import { includesCode, scanCode } from "@/lib/scan"
import { money, quantity } from "@/lib/flow/format"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import type { ProductCatalog } from "@/lib/desk-load"
import { stockLocations } from "@/lib/locations"
import { removeUnreferencedProductImages, signProductImageUrls } from "@/lib/storage"

type ProductRow = {
  id: string
  sku: string
  barcode: string | null
  name: string
  description: string | null
  price: number
  cost: number
  weight_grams: number | null
  supplier_sku: string | null
  pack_size: string | null
  track_inventory: boolean
  is_visible: boolean
  sort_order: number
  status: string
  product_type: string
  parent_id: string | null
  brand_id: string | null
  category_id: string | null
  unit: string
  tax_mode: string
  tax_rate: number | null
  variant_key: string | null
}

type BrandRow = { id: string; name: string }
type CategoryRow = { id: string; name: string; parent_id?: string | null; tracks_imei?: boolean }

const TYPE_LABEL: Record<string, string> = {
  standard: "Standard",
  variable: "Variable",
  bundle: "Bundle",
  variant: "Variant",
}
export function ProductDesk({
  businessKey,
  initial = null,
}: {
  businessKey: string
  initial?: ProductCatalog | null
}) {
  const [creatingOpen, setCreatingOpen] = useState(false)
  return (
    <FlowFrame
      businessKey={businessKey}
      title="Products"
      description="Standard, variable, and bundle products share this catalog."
    >
      {({ business, supabase }) => (
        <ProductEditor
          business={business}
          supabase={supabase}
          initial={initial}
          creatingOpen={creatingOpen}
          setCreatingOpen={setCreatingOpen}
        />
      )}
    </FlowFrame>
  )
}

function ProductEditor({
  business,
  supabase,
  initial,
  creatingOpen,
  setCreatingOpen,
}: {
  business: BusinessRecord
  supabase: FlowClient
  initial: ProductCatalog | null
  creatingOpen: boolean
  setCreatingOpen: (open: boolean) => void
}) {
  const [rows, setRows] = useState<ProductRow[]>(initial?.rows ?? [])
  const [images, setImages] = useState<Record<string, string>>({})
  const [imagePaths, setImagePaths] = useState(initial?.imagePaths ?? [])
  const [brands, setBrands] = useState<BrandRow[]>(initial?.brands ?? [])
  const [categories, setCategories] = useState<CategoryRow[]>(initial?.categories ?? [])
  const [editProductId, setEditProductId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ProductRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [typeFilter, setTypeFilter] = useState<string>("all")
  const [ready, setReady] = useState(Boolean(initial))
  const [createNonce, setCreateNonce] = useState(0)
  const [locationId, setLocationId] = useState("all")
  const [places, setPlaces] = useState<StockPlace[]>(initial ? stockPlaces(initial.places) : [])
  const [balances, setBalances] = useState<BalanceRow[]>(initial?.balances ?? [])

  const stockable = useMemo(
    () => rows.filter((row) => row.product_type === "standard" || row.product_type === "variant"),
    [rows],
  )
  const parents = useMemo(
    () => rows.filter((row) => row.product_type !== "variant"),
    [rows],
  )
  const filteredParents = useMemo(
    () => (typeFilter === "all" ? parents : parents.filter((row) => row.product_type === typeFilter)),
    [parents, typeFilter],
  )
  const stockByProduct = useMemo(() => {
    const warehouseIds =
      locationId === "all" ? null : new Set(places.find((place) => place.id === locationId)?.warehouseIds ?? [])
    const totals = new Map<string, number>()
    for (const balance of balances) {
      if (warehouseIds && !warehouseIds.has(balance.location_id)) continue
      totals.set(balance.product_id, (totals.get(balance.product_id) ?? 0) + Number(balance.quantity))
    }
    return totals
  }, [balances, locationId, places])

  const variantsByParent = useMemo(() => {
    const map = new Map<string, ProductRow[]>()
    for (const row of rows) {
      if (row.product_type !== "variant" || !row.parent_id) continue
      const list = map.get(row.parent_id) ?? []
      list.push(row)
      map.set(row.parent_id, list)
    }
    return map
  }, [rows])

  const load = useCallback(async () => {
    const [productRes, brandRes, categoryRes, imageRes, locationRes, balanceRes] = await Promise.all([
      supabase
        .from("products")
        .select(
          "id, sku, barcode, name, description, price, cost, weight_grams, supplier_sku, pack_size, track_inventory, is_visible, sort_order, status, product_type, parent_id, brand_id, category_id, unit, tax_mode, tax_rate, variant_key",
        )
        .eq("business_id", business.id)
        .order("sort_order")
        .order("name"),
      supabase.from("brands").select("id, name").eq("business_id", business.id).order("name"),
      supabase.from("categories").select("id, name, parent_id, tracks_imei").eq("business_id", business.id).order("name"),
      supabase.from("product_images").select("product_id, path, is_primary, sort_order").eq("business_id", business.id),
      supabase
        .from("locations")
        .select("id, name, kind, is_active, parent_store_id, fulfillment_warehouse_id")
        .eq("business_id", business.id)
        .order("name"),
      supabase.from("inventory_balances").select("product_id, location_id, quantity").eq("business_id", business.id),
    ])
    if (productRes.error) toast.error(productRes.error.message)
    if (brandRes.error) toast.error(brandRes.error.message)
    if (categoryRes.error) toast.error(categoryRes.error.message)
    if (imageRes.error) toast.error(imageRes.error.message)
    if (locationRes.error) toast.error(locationRes.error.message)
    if (balanceRes.error) toast.error(balanceRes.error.message)
    setRows((productRes.data as ProductRow[] | null) ?? [])
    setBrands(brandRes.data ?? [])
    setCategories(categoryRes.data ?? [])
    setImagePaths(imageRes.data ?? [])
    setPlaces(stockPlaces(locationRes.data ?? []))
    setBalances(balanceRes.data ?? [])
  }, [business.id, supabase])

  useEffect(() => {
    if (initial) return
    let cancelled = false
    void (async () => {
      await load()
      if (!cancelled) setReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [business.id, initial, load, supabase])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    const visible = new Set(
      rows.filter((row) => row.product_type !== "variable").map((row) => row.id),
    )
    const paths = imagePaths.filter((image) => visible.has(image.product_id))
    void imageUrls(supabase, paths)
      .then((next) => {
        if (!cancelled) setImages(next)
      })
      .catch((signError) => {
        if (!cancelled) {
          toast.error(signError instanceof Error ? signError.message : "Could not load product images.")
          setImages({})
        }
      })
    return () => {
      cancelled = true
    }
  }, [imagePaths, ready, rows, supabase])

  const columns = useMemo<ColumnDef<DataTableFeatures, ProductRow>[]>(
    () => [
      {
        accessorKey: "sku",
        header: ({ column }) => <DataTableColumnHeader column={column} title="SKU" />,
        filterFn: "includesString",
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            {row.original.product_type === "variable" ? null : images[row.original.id] ? (
              <div
                className="size-10 shrink-0 rounded-md border bg-cover bg-center"
                style={{ backgroundImage: `url(${images[row.original.id]})` }}
                role="img"
                aria-label=""
              />
            ) : (
              <div className="grid size-10 shrink-0 place-items-center rounded-md border bg-muted text-muted-foreground">
                <ImageIcon className="size-4" />
              </div>
            )}
            <span>{row.original.sku}</span>
          </div>
        ),
      },
      {
        accessorKey: "name",
        meta: { cellClassName: "whitespace-normal" },
        header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
        cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
        filterFn: (row, _columnId, value) => {
          const needle = scanCode(String(value ?? ""))
          const product = row.original
          return [product, ...(variantsByParent.get(product.id) ?? [])].some(
            (item) => item.name.toLowerCase().includes(needle) || includesCode(item, needle),
          )
        },
      },
      {
        accessorKey: "product_type",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Type" />,
        cell: ({ row }) => TYPE_LABEL[row.original.product_type] ?? row.original.product_type,
        filterFn: "includesString",
      },
      {
        accessorKey: "cost",
        meta: { align: "right" },
        header: ({ column }) => <DataTableColumnHeader column={column} title="Cost price" />,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.product_type === "variable" ? "—" : money(Number(row.original.cost), business.currency)}
          </span>
        ),
      },
      {
        accessorKey: "price",
        meta: { align: "right" },
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sell price" />,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.product_type === "variable" ? "—" : money(Number(row.original.price), business.currency)}
          </span>
        ),
      },
      {
        id: "margin",
        meta: { align: "right" },
        header: ({ column }) => <DataTableColumnHeader column={column} title="Margin" />,
        accessorFn: (row) => margin(Number(row.price), Number(row.cost)),
        cell: ({ row }) => {
          if (row.original.product_type === "variable") return <span className="tabular-nums">—</span>
          const ratio = margin(Number(row.original.price), Number(row.original.cost))
          return <span className="tabular-nums">{ratio === null ? "—" : `${(ratio * 100).toFixed(1)}%`}</span>
        },
      },
      {
        id: "stock",
        meta: { align: "right" },
        header: ({ column }) => <DataTableColumnHeader column={column} title="Stock" />,
        accessorFn: (row) => stockQuantity(row, stockByProduct, variantsByParent),
        cell: ({ row }) => {
          const onHand = stockQuantity(row.original, stockByProduct, variantsByParent)
          return <span className="tabular-nums">{onHand === null ? "—" : quantity(onHand)}</span>
        },
      },
      {
        accessorKey: "status",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <DataTableRowActions
            onEdit={() => setEditProductId(row.original.id)}
            onDelete={() => setPendingDelete(row.original)}
          />
        ),
      },
    ],
    [business.currency, images, stockByProduct, variantsByParent],
  )

  async function remove() {
    if (!pendingDelete) return
    setDeleting(true)
    const imageRows = await supabase
      .from("product_images")
      .select("path")
      .eq("business_id", business.id)
      .eq("product_id", pendingDelete.id)
    const variantRows = pendingDelete.product_type === "variable"
      ? await supabase.from("products").select("id").eq("business_id", business.id).eq("parent_id", pendingDelete.id)
      : { data: [] as { id: string }[], error: null }
    const variantIds = (variantRows.data ?? []).map((row) => row.id)
    const variantImages = variantIds.length
      ? await supabase.from("product_images").select("path").eq("business_id", business.id).in("product_id", variantIds)
      : { data: [] as { path: string }[], error: null }
    const paths = [...(imageRows.data ?? []), ...(variantImages.data ?? [])].map((row) => row.path)
    const loadError = imageRows.error || variantRows.error || variantImages.error
    if (loadError) {
      setDeleting(false)
      toast.error(loadError.message)
      return
    }
    const { error } = await supabase.from("products").delete().eq("id", pendingDelete.id).eq("business_id", business.id)
    if (error) {
      setDeleting(false)
      toast.error(error.message)
      return
    }
    try {
      await removeUnreferencedProductImages(supabase, business.id, paths)
    } catch (removeError) {
      setDeleting(false)
      toast.error(removeError instanceof Error ? removeError.message : "Product deleted, but an image could not be removed.")
      await load()
      return
    }
    setDeleting(false)
    toast.success("Product deleted.")
    setPendingDelete(null)
    await load()
  }

  return (
    <div className="flex flex-col gap-4">
      <ProductCreateView
        key={createNonce}
        open={creatingOpen}
        business={business}
        supabase={supabase}
        brands={brands}
        categories={categories}
        stockable={stockable}
        onCancel={() => setCreatingOpen(false)}
        onCreated={async () => {
          setCreatingOpen(false)
          await load()
        }}
      />
      <Card>
        <CardHeader className="flex flex-col items-start justify-between gap-4 space-y-0 sm:flex-row">
          <div className="space-y-1.5">
            <CardTitle>Catalog</CardTitle>
            <CardDescription>
              {ready ? (
                filteredParents.length === 0 ? "No products yet." : `${filteredParents.length} products`
              ) : (
                <Skeleton className="h-4 w-24" />
              )}
            </CardDescription>
          </div>
          <Button
            type="button"
            onClick={() => {
              setCreateNonce((current) => current + 1)
              setCreatingOpen(true)
            }}
          >
            Add product
          </Button>
        </CardHeader>
        <CardContent>
          {ready ? (
          <DataTable
            columns={columns}
            data={filteredParents}
            filterColumn="name"
            filterPlaceholder="Search name, SKU, or barcode…"
            empty="Add a product to start procurement."
            getRowId={(row) => row.id}
            emptySubRows="No variants yet."
            getSubRows={(row) =>
              row.product_type === "variable" ? (variantsByParent.get(row.id) ?? []) : null
            }
            toolbar={
              <>
                <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value ?? "all")}>
                  <SelectTrigger className="w-full sm:w-40">
                    <SelectValue placeholder="All types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All types</SelectItem>
                    <SelectItem value="standard">Standard</SelectItem>
                    <SelectItem value="variable">Variable</SelectItem>
                    <SelectItem value="bundle">Bundle</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={locationId}
                  items={{ all: "All locations", ...Object.fromEntries(places.map((place) => [place.id, place.name])) }}
                  onValueChange={(value) => setLocationId(value ?? "all")}
                >
                  <SelectTrigger className="ml-auto w-full sm:w-48" aria-label="Location">
                    <SelectValue placeholder="All locations" />
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="all">All locations</SelectItem>
                    {places.map((place) => (
                      <SelectItem key={place.id} value={place.id}>
                        {place.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            }
          />
          ) : (
            <TableSkeleton columns={7} />
          )}
        </CardContent>
      </Card>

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
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete product"
        description={
          pendingDelete ? `Delete ${pendingDelete.name}? Sales and shipments that use it will block this.` : ""
        }
        pending={deleting}
        onOpenChange={(next) => {
          if (!next) setPendingDelete(null)
        }}
        onConfirm={() => void remove()}
      />
    </div>
  )
}

type BalanceRow = { product_id: string; location_id: string; quantity: number }
type LocationChoice = {
  id: string
  name: string
  kind: string
  is_active: boolean
  parent_store_id: string | null
  fulfillment_warehouse_id: string | null
}
type StockPlace = { id: string; name: string; warehouseIds: string[] }

function stockPlaces(rows: LocationChoice[]): StockPlace[] {
  return stockLocations(rows.filter((row) => row.is_active)).map((row) => ({
    id: row.id,
    name: row.name,
    warehouseIds: row.kind === "warehouse" ? [row.id] : row.fulfillment_warehouse_id ? [row.fulfillment_warehouse_id] : [row.id],
  }))
}

function stockQuantity(row: ProductRow, totals: Map<string, number>, variantsByParent: Map<string, ProductRow[]>) {
  if (row.product_type === "variable") {
    return (variantsByParent.get(row.id) ?? []).reduce((sum, variant) => sum + (totals.get(variant.id) ?? 0), 0)
  }
  if (!row.track_inventory) return null
  return totals.get(row.id) ?? 0
}

async function imageUrls(
  supabase: FlowClient,
  images: { product_id: string; path: string; is_primary: boolean; sort_order: number }[],
) {
  const chosen = new Map<string, { path: string; is_primary: boolean; sort_order: number }>()
  for (const image of images) {
    const current = chosen.get(image.product_id)
    if (
      !current ||
      (image.is_primary && !current.is_primary) ||
      (image.is_primary === current.is_primary && image.sort_order < current.sort_order)
    ) {
      chosen.set(image.product_id, image)
    }
  }
  const signed = await signProductImageUrls(supabase, [...chosen.values()].map((image) => image.path))
  return Object.fromEntries(
    [...chosen].map(([id, image]) => [id, signed.get(image.path) ?? ""]),
  )
}
