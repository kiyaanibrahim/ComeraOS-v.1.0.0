"use client"

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { Boxes, ChevronDown, ImageIcon, Layers, Package, Plus, X } from "lucide-react"

import { UnsavedChangesDialog, useUnsavedChanges } from "@/components/unsaved-changes"
import {
  defaultUnit,
  Field,
  NameChoice,
  ProductLocationsEditor,
  ProductPricingFields,
  ProductTaxesEditor,
  ProductUnitsEditor,
  Section,
  type Named,
  type StoreRow,
  type TaxRow,
  type UnitRow,
} from "@/components/products/product-form"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { FormSkeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/sonner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { parseImeis } from "@/lib/imei"
import { capabilitiesFor } from "@/lib/retail-category"
import { findByCode, includesCode, stopScanSubmit } from "@/lib/scan"
import { stockLocations } from "@/lib/locations"
import { autoSku } from "@/lib/flow/codes"
import { money } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { cn, randomUUID } from "@/lib/utils"

import {
  OPTION_PRESETS,
  buildVariantDrafts,
  categorySlug,
  variantLabel,
  type ComponentDraft,
  type OptionDraft,
  type ProductType,
  type VariantDraft,
} from "./product-drafts"

type CatalogRow = {
  id: string
  sku: string
  barcode?: string | null
  name: string
  price: number
  cost: number
  product_type: string
}

type LocalImage = { id: string; file: File; url: string }

const TYPE_CARDS: { id: ProductType; index: string; title: string; description: string; icon: typeof Package }[] = [
  { id: "standard", index: "01", title: "Standard", description: "Single item", icon: Package },
  { id: "variable", index: "02", title: "Variable", description: "Multiple variants", icon: Layers },
  { id: "bundle", index: "03", title: "Bundle", description: "Combined items", icon: Boxes },
]

export function ProductCreateView({
  open,
  business,
  supabase,
  brands: brandOptions,
  categories: categoryOptions,
  stockable,
  onCancel,
  onCreated,
}: {
  open: boolean
  business: BusinessRecord
  supabase: FlowClient
  brands: { id: string; name: string }[]
  categories: { id: string; name: string; parent_id?: string | null; tracks_imei?: boolean }[]
  stockable: CatalogRow[]
  onCancel: () => void
  onCreated: () => Promise<void>
}) {
  const [pending, setPending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [productId] = useState(() => randomUUID())
  const [productType, setProductType] = useState<ProductType>("standard")
  const [sku, setSku] = useState("")
  const [barcode, setBarcode] = useState("")
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [price, setPrice] = useState("0")
  const [cost, setCost] = useState("0")
  const [brands, setBrands] = useState<Named[]>(brandOptions)
  const [categories, setCategories] = useState<Named[]>(categoryOptions)
  const [suppliers, setSuppliers] = useState<Named[]>([])
  const [brandId, setBrandId] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [supplierId, setSupplierId] = useState("")
  const [track, setTrack] = useState(true)
  const [trackImei, setTrackImei] = useState(false)
  const [trackExpiry, setTrackExpiry] = useState(false)
  const capabilities = capabilitiesFor(business.retail_category)
  const electronics = capabilities.imei
  const foodBeverage = capabilities.expiry
  const [openingQty, setOpeningQty] = useState("")
  const [openingLocation, setOpeningLocation] = useState("")
  const [openingImeis, setOpeningImeis] = useState("")
  const [openingLot, setOpeningLot] = useState("")
  const [openingExpiry, setOpeningExpiry] = useState("")
  const [weightGrams, setWeightGrams] = useState("")
  const [packSize, setPackSize] = useState("")
  const [reorder, setReorder] = useState("0")
  const [companyReorder, setCompanyReorder] = useState("0")
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([])
  const [stores, setStores] = useState<StoreRow[]>([])
  const [units, setUnits] = useState<UnitRow[]>([defaultUnit()])
  const [taxes, setTaxes] = useState<TaxRow[]>([])
  const [images, setImages] = useState<LocalImage[]>([])
  const [assigned, setAssigned] = useState<Record<string, string>>({})
  const [options, setOptions] = useState<OptionDraft[]>([])
  const [variants, setVariants] = useState<VariantDraft[]>([])
  const [components, setComponents] = useState<ComponentDraft[]>([])
  const [componentSearch, setComponentSearch] = useState("")
  const [componentError, setComponentError] = useState("")
  const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>([])
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkPrice, setBulkPrice] = useState("")
  const [bulkCost, setBulkCost] = useState("")
  const [bulkStatus, setBulkStatus] = useState("active")
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([])
  const [optionMenuOpen, setOptionMenuOpen] = useState(false)
  const imagesRef = useRef(images)
  imagesRef.current = images

  const unsaved = useUnsavedChanges(
    open &&
      (name.trim() !== "" ||
        description.trim() !== "" ||
        variants.length > 0 ||
        components.length > 0 ||
        options.length > 0 ||
        images.length > 0),
  )

  useEffect(() => {
    setBrands(brandOptions)
  }, [brandOptions])

  useEffect(() => {
    setCategories(categoryOptions)
  }, [categoryOptions])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    void Promise.all([
      supabase.from("suppliers").select("id, name").eq("business_id", business.id).order("name"),
      supabase.from("locations").select("id, name, kind, parent_store_id").eq("business_id", business.id).order("name"),
      supabase.from("business_taxes").select("id, name, rate, rate_kind, default_for_new, position").eq("business_id", business.id).order("position").order("name"),
    ]).then(([supplierRes, locationRes, taxRes]) => {
      if (cancelled) return
      const error = supplierRes.error || locationRes.error || taxRes.error
      if (error) {
        toast.error(error.message)
        setLoading(false)
        return
      }
      const locationRows = locationRes.data ?? []
      setSuppliers(supplierRes.data ?? [])
      const openingLocations = stockLocations(locationRows)
      setLocations(openingLocations.map((location) => ({ id: location.id, name: location.name })))
      setOpeningLocation((current) => current || openingLocations[0]?.id || "")
      setStores(
        locationRows
          .filter((location) => location.kind === "store" || location.kind === "site")
          .map((location) => ({ id: location.id, name: location.name, applicable: true })),
      )
      setTaxes(
        (taxRes.data ?? []).map((tax) => ({
          id: tax.id,
          businessTaxId: tax.id,
          name: tax.name,
          rate: String(tax.rate),
          rateKind: tax.rate_kind === "fixed" ? "fixed" : "percent",
          applicable: tax.default_for_new,
        })),
      )
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [business.id, open, supabase])

  useEffect(() => {
    return () => {
      for (const image of imagesRef.current) URL.revokeObjectURL(image.url)
    }
  }, [])

  useEffect(() => {
    if (productType !== "variable") {
      setVariants([])
      setSelectedVariantIds([])
      return
    }
    setVariants((current) => buildVariantDrafts(options, current, price, cost))
  }, [options, productType, price, cost])

  const searchableComponents = stockable.filter((product) => {
    const query = componentSearch.trim().toLowerCase()
    if (!query) return false
    return product.name.toLowerCase().includes(query) || includesCode(product, query)
  })

  function addComponent(product: CatalogRow) {
    if (components.some((item) => item.component_id === product.id)) return false
    setComponents((current) => [
      ...current,
      {
        component_id: product.id,
        quantity: "1",
        label: `${product.name} (${product.sku})`,
        cost: Number(product.cost),
        price: Number(product.price),
      },
    ])
    setComponentSearch("")
    return true
  }

  const bundleCost = useMemo(
    () => components.reduce((sum, component) => sum + component.cost * (Number(component.quantity) || 0), 0),
    [components],
  )
  const bundleRetail = useMemo(
    () => components.reduce((sum, component) => sum + component.price * (Number(component.quantity) || 0), 0),
    [components],
  )
  const baseName = units.find((unit) => unit.isBase)?.name || "each"

  const variantGroups = useMemo(() => {
    const firstOption = options[0]?.name.trim() ?? ""
    const groups = new Map<string, VariantDraft[]>()
    for (const variant of variants) {
      const key = variant.option_values.find((item) => item.option === firstOption)?.value ?? "Variants"
      const list = groups.get(key) ?? []
      list.push(variant)
      groups.set(key, list)
    }
    return [...groups.entries()]
  }, [options, variants])

  function addOption(nameValue: string) {
    const next = nameValue.trim()
    setOptionMenuOpen(false)
    if (!next) {
      setOptions((current) => [...current, { name: "", values: [] }])
      return
    }
    if (options.some((option) => option.name.toLowerCase() === next.toLowerCase())) return
    setOptions((current) => [...current, { name: next, values: [] }])
  }

  function addOptionValue(index: number, value: string) {
    const next = value.trim()
    if (!next) return
    setOptions((current) =>
      current.map((option, optionIndex) => {
        if (optionIndex !== index) return option
        if (option.values.some((item) => item.toLowerCase() === next.toLowerCase())) return option
        return { ...option, values: [...option.values, next] }
      }),
    )
  }

  function applyBulk() {
    setVariants((current) =>
      current.map((variant) =>
        selectedVariantIds.includes(variant.id)
          ? {
              ...variant,
              price: bulkPrice.trim() || variant.price,
              cost: bulkCost.trim() || variant.cost,
              status: bulkStatus || variant.status,
            }
          : variant,
      ),
    )
    setBulkOpen(false)
    setBulkPrice("")
    setBulkCost("")
  }

  async function createNamed(
    table: "brands" | "categories" | "suppliers",
    rawName: string,
    existing: Named[],
    setExisting: (value: Named[]) => void,
    setSelected: (value: string) => void,
  ) {
    const nextName = rawName.trim()
    if (!nextName) return false
    const match = existing.find((item) => item.name.toLowerCase() === nextName.toLowerCase())
    if (match) {
      setSelected(match.id)
      return true
    }
    const inserted =
      table === "categories"
        ? await supabase.from("categories").insert({ business_id: business.id, name: nextName, slug: categorySlug(nextName) }).select("id").single()
        : await supabase.from(table).insert({ business_id: business.id, name: nextName }).select("id").single()
    if (inserted.error || !inserted.data) {
      toast.error(inserted.error?.message ?? "Could not add that option.")
      return false
    }
    setExisting([...existing, { id: inserted.data.id, name: nextName }].sort((a, b) => a.name.localeCompare(b.name)))
    setSelected(inserted.data.id)
    return true
  }

  function addLocalImage(file: File) {
    setImages((current) => [...current, { id: randomUUID(), file, url: URL.createObjectURL(file) }])
  }

  function removeLocalImage(image: LocalImage) {
    URL.revokeObjectURL(image.url)
    setImages((current) => current.filter((item) => item.id !== image.id))
    setAssigned((current) => Object.fromEntries(Object.entries(current).filter(([, id]) => id !== image.id)))
  }

  async function persistCatalogue(namedUnits: UnitRow[], base: UnitRow) {
    const variantIds = productType === "variable" ? variants.map((variant) => variant.id) : []
    const parentTrack = productType === "variable" ? false : track
    const parentUpdate = await supabase
      .from("products")
      .update({
        supplier_id: supplierId || null,
        track_inventory: parentTrack,
        reorder_level: Number(reorder) || 0,
        company_reorder_level: Number(companyReorder) || 0,
        unit: base.name,
        cost: productType === "bundle" ? bundleCost : Number(cost) || 0,
        price: Number(price) || 0,
      })
      .eq("id", productId)
      .eq("business_id", business.id)
    if (parentUpdate.error) throw parentUpdate.error

    if (variantIds.length) {
      const variantUpdate = await supabase
        .from("products")
        .update({
          supplier_id: supplierId || null,
          reorder_level: Number(reorder) || 0,
          company_reorder_level: Number(companyReorder) || 0,
          unit: base.name,
        })
        .in("id", variantIds)
        .eq("business_id", business.id)
      if (variantUpdate.error) throw variantUpdate.error
    }

    const productIds = [productId, ...variantIds]
    if (stores.length) {
      const insertedLocations = await supabase.from("product_locations").insert(
        productIds.flatMap((id) =>
          stores.map((store) => ({
            business_id: business.id,
            product_id: id,
            location_id: store.id,
            applicable: store.applicable,
          })),
        ),
      )
      if (insertedLocations.error) throw insertedLocations.error
    }

    const insertedUnits = await supabase.from("product_units").insert(
      productIds.flatMap((id) =>
        namedUnits.map((unit, index) => ({
          business_id: business.id,
          product_id: id,
          name: unit.name,
          factor: unit.isBase ? 1 : Number(unit.factor) || 1,
          is_base: unit.isBase,
          is_default: unit.isDefault,
          position: index,
        })),
      ),
    )
    if (insertedUnits.error) throw insertedUnits.error

    const namedTaxes = taxes.filter((tax) => tax.businessTaxId && tax.name.trim())
    if (namedTaxes.length) {
      const insertedTaxes = await supabase.from("product_taxes").insert(
        productIds.flatMap((id) =>
          namedTaxes.map((tax, index) => ({
            business_id: business.id,
            product_id: id,
            business_tax_id: tax.businessTaxId,
            name: tax.name,
            rate: Number(tax.rate) || 0,
            rate_kind: tax.rateKind,
            applicable: tax.applicable,
            position: index,
          })),
        ),
      )
      if (insertedTaxes.error) throw insertedTaxes.error
    }

    const uploaded = new Map<string, string>()
    for (const [index, image] of images.entries()) {
      const path = `${business.id}/${productId}/${randomUUID()}-${image.file.name.replace(/[^\w.-]+/g, "-")}`
      const stored = await supabase.storage.from("product-images").upload(path, image.file, { contentType: image.file.type })
      if (stored.error) throw stored.error
      const inserted = await supabase.from("product_images").insert({
        business_id: business.id,
        product_id: productId,
        path,
        sort_order: index,
        is_primary: index === 0,
      })
      if (inserted.error) {
        await supabase.storage.from("product-images").remove([path])
        throw inserted.error
      }
      uploaded.set(image.id, path)
    }

    if (productType === "variable") {
      for (const variant of variants) {
        const imageId = assigned[variant.id]
        const path = imageId ? uploaded.get(imageId) : undefined
        if (!path) continue
        const inserted = await supabase.from("product_images").insert({
          business_id: business.id,
          product_id: variant.id,
          path,
          sort_order: 0,
          is_primary: true,
        })
        if (inserted.error) throw inserted.error
      }
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      toast.error("Product name is required.")
      return
    }
    if (productType === "variable" && variants.length === 0) {
      toast.error("Add option values to generate variants.")
      return
    }
    if (productType === "bundle" && components.length === 0) {
      toast.error("Add at least one bundle item.")
      return
    }
    const namedUnits = units.map((unit) => ({ ...unit, name: unit.name.trim() })).filter((unit) => unit.name)
    if (namedUnits.filter((unit) => unit.isBase).length !== 1) {
      toast.error("Choose one base unit.")
      return
    }
    const base = namedUnits.find((unit) => unit.isBase)!
    const opening = Number(openingQty) || 0
    const imeis = parseImeis(openingImeis)
    const lot = openingLot.trim()
    if (productType === "standard" && track && opening > 0 && openingLocation && electronics && trackImei && imeis.length !== opening) {
      toast.error("Enter one IMEI for each opening unit.")
      return
    }
    if (productType === "standard" && track && opening > 0 && openingLocation && foodBeverage && trackExpiry) {
      if (!lot) {
        toast.error("Enter a lot code for opening stock.")
        return
      }
      if (!openingExpiry) {
        toast.error("Enter an expiry date for opening stock.")
        return
      }
    }
    setPending(true)
    try {
      await callRpc(supabase, "save_product", {
        p_business_id: business.id,
        p_payload: {
          id: productId,
          product_type: productType,
          sku: sku.trim() || autoSku(productId),
          barcode: productType === "variable" ? null : barcode.trim() || null,
          name: name.trim(),
          description: description.trim() || null,
          price: Number(price) || 0,
          cost: productType === "bundle" ? bundleCost : Number(cost) || 0,
          weight_grams: capabilities.weight && weightGrams.trim() !== "" ? Number(weightGrams) : null,
          supplier_sku: sku.trim() || autoSku(productId),
          pack_size: capabilities.packSize ? packSize.trim() || null : null,
          track_inventory: productType === "standard" ? track : false,
          track_imei: productType === "standard" && electronics && trackImei,
          track_expiry: productType === "standard" && foodBeverage && trackExpiry,
          is_visible: true,
          sort_order: 0,
          status: "active",
          unit: base.name,
          tax_mode: "inherit",
          tax_rate: null,
          brand_id: brandId || null,
          category_id: categoryId || null,
          options:
            productType === "variable"
              ? options
                  .filter((option) => option.name.trim() && option.values.length > 0)
                  .map((option) => ({ name: option.name.trim(), values: option.values }))
              : [],
          variants:
            productType === "variable"
              ? variants.map((variant) => ({
                  id: variant.id,
                  sku: variant.sku.trim(),
                  barcode: variant.barcode.trim() || null,
                  price: Number(variant.price) || 0,
                  cost: Number(variant.cost) || 0,
                  status: variant.status,
                  variant_key: variant.variant_key,
                  option_values: variant.option_values,
                  image_path: null,
                }))
              : [],
          components:
            productType === "bundle"
              ? components.map((component) => ({
                  component_id: component.component_id,
                  quantity: Number(component.quantity) || 0,
                }))
              : [],
          images: [],
        },
      })
      await persistCatalogue(namedUnits, base)
      if (productType === "standard" && track && opening > 0 && openingLocation) {
        await callRpc(supabase, "adjust_inventory", {
          p_business_id: business.id,
          p_product_id: productId,
          p_location_id: openingLocation,
          p_quantity: opening,
          p_reason: "opening",
          ...(electronics && trackImei ? { p_imeis: imeis } : {}),
          ...(foodBeverage && trackExpiry
            ? { p_lot_code: lot, p_expires_on: openingExpiry }
            : {}),
        })
      }
      toast.success("Product saved.")
      await onCreated()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save product.")
    } finally {
      setPending(false)
    }
  }

  const packPresets = capabilities.flavourWeightPresets
    ? OPTION_PRESETS
    : OPTION_PRESETS.filter((preset) => preset !== "Flavour" && preset !== "Weight")
  const unusedPresets = packPresets.filter(
    (preset) => !options.some((option) => option.name.toLowerCase() === preset.toLowerCase()),
  )

  return (
    <>
      <UnsavedChangesDialog open={unsaved.open} onStay={unsaved.stay} onLeave={unsaved.leave} />
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onCancel()
        }}
      >
        <SheetContent
          overlayClassName="top-12! bottom-0! h-auto! max-h-none!"
          className="top-12! bottom-0! h-auto! max-h-none! w-full gap-0 overflow-hidden sm:max-w-3xl data-[side=right]:sm:max-w-3xl"
          style={{ maxHeight: "none", height: "auto" }}
        >
          <SheetHeader className="shrink-0">
            <SheetTitle className="text-xl">New product</SheetTitle>
            <SheetDescription>Add a product to your catalogue.</SheetDescription>
          </SheetHeader>
          <form id="new-product-form" className="flex min-h-0 flex-1 flex-col" onSubmit={create}>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {loading ? (
                <div className="px-4 pb-4">
                  <FormSkeleton />
                </div>
              ) : (
                <div className="flex flex-col gap-6 px-4 pb-4">
                  <Section title="Product type" description="Choose how this product is sold.">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {TYPE_CARDS.map((item) => {
                        const Icon = item.icon
                        const selected = productType === item.id
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setProductType(item.id)
                              setTrack(item.id === "standard")
                              if (item.id !== "variable") {
                                setOptions([])
                                setVariants([])
                              }
                              if (item.id !== "bundle") setComponents([])
                            }}
                            className={cn(
                              "flex min-h-24 flex-col items-start gap-3 rounded-xl border p-4 text-left transition-colors",
                              selected ? "border-foreground bg-muted/40" : "hover:bg-muted/40",
                            )}
                          >
                            <span className="flex w-full items-center justify-between">
                              <span className="text-xs text-muted-foreground">{item.index}</span>
                              <Icon className="size-4" />
                            </span>
                            <span>
                              <span className="block font-medium">{item.title}</span>
                              <span className="text-sm text-muted-foreground">{item.description}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </Section>

                  <Section title="Basic information">
                    <Field label="Product name" htmlFor="create-name">
                      <Input id="create-name" value={name} onValueChange={setName} />
                    </Field>
                    <div className="grid items-start gap-4 sm:grid-cols-2">
                      <NameChoice
                        label="Brand"
                        placeholder="Enter brand name"
                        value={brandId}
                        options={brands}
                        onSelect={setBrandId}
                        onCreate={(next) => createNamed("brands", next, brands, setBrands, setBrandId)}
                      />
                      <NameChoice
                        label="Category"
                        placeholder="Enter category name"
                        value={categoryId}
                        options={categories}
                        onSelect={setCategoryId}
                        onCreate={(next) => createNamed("categories", next, categories, setCategories, setCategoryId)}
                      />
                    </div>
                    <div className="grid items-start gap-4 sm:grid-cols-2">
                      <NameChoice
                        label="Supplier"
                        placeholder="Enter supplier name"
                        value={supplierId}
                        options={suppliers}
                        onSelect={setSupplierId}
                        onCreate={(next) => createNamed("suppliers", next, suppliers, setSuppliers, setSupplierId)}
                      />
                    </div>
                    <Field label="Description" htmlFor="create-description">
                      <Textarea id="create-description" value={description} onChange={(event) => setDescription(event.target.value)} />
                    </Field>
                  </Section>

                  {productType === "variable" ? (
                    <>
                      <Section title="Variant options" description="Define the attributes and values customers can choose.">
                        <Popover open={optionMenuOpen} onOpenChange={setOptionMenuOpen}>
                          <PopoverTrigger render={<Button type="button" variant="outline" />}>
                            <Plus />
                            Add option
                          </PopoverTrigger>
                          <PopoverContent align="start" className="z-[80] w-48 p-1">
                            {unusedPresets.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                className="flex w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                                onClick={() => addOption(preset)}
                              >
                                {preset}
                              </button>
                            ))}
                            <button
                              type="button"
                              className="flex w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                              onClick={() => addOption("")}
                            >
                              Custom option
                            </button>
                          </PopoverContent>
                        </Popover>
                        {options.map((option, index) => (
                          <OptionEditor
                            key={`${option.name}-${index}`}
                            option={option}
                            onName={(value) =>
                              setOptions((current) =>
                                current.map((item, itemIndex) => (itemIndex === index ? { ...item, name: value } : item)),
                              )
                            }
                            onAddValue={(value) => addOptionValue(index, value)}
                            onRemoveValue={(value) =>
                              setOptions((current) =>
                                current.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, values: item.values.filter((entry) => entry !== value) }
                                    : item,
                                ),
                              )
                            }
                            onRemove={() => setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                          />
                        ))}
                      </Section>
                      <Section
                        title="Variants"
                        description={`${name.trim() || "Product"} · ${variants.length} combination${variants.length === 1 ? "" : "s"}`}
                        action={
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={selectedVariantIds.length === 0}
                            onClick={() => setBulkOpen(true)}
                          >
                            Bulk edit
                          </Button>
                        }
                      >
                        {variants.length === 0 ? (
                          <p className="text-sm text-muted-foreground">Add option values to generate combinations.</p>
                        ) : (
                          <>
                            <div className="grid gap-2">
                              {variants.map((variant) => {
                                const chosen = images.find((image) => image.id === assigned[variant.id])
                                return (
                                  <div key={variant.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-md border px-3 py-2">
                                    <Popover>
                                      <PopoverTrigger
                                        render={
                                          <button
                                            type="button"
                                            className="size-10 overflow-hidden rounded-md border bg-muted bg-cover bg-center"
                                            style={chosen ? { backgroundImage: `url(${chosen.url})` } : undefined}
                                            aria-label={`Assign image to ${variantLabel(variant)}`}
                                          />
                                        }
                                      >
                                        {chosen ? null : <ImageIcon className="mx-auto size-4 text-muted-foreground" />}
                                      </PopoverTrigger>
                                      <PopoverContent className="w-72 gap-2 p-3">
                                        <p className="text-sm font-medium">Assign a picture</p>
                                        {images.length === 0 ? (
                                          <p className="text-sm text-muted-foreground">Upload an image first.</p>
                                        ) : (
                                          <div className="grid grid-cols-4 gap-2">
                                            {images.map((image) => (
                                              <button
                                                key={image.id}
                                                type="button"
                                                className={`size-14 rounded-md border bg-cover bg-center ${chosen?.id === image.id ? "border-primary" : ""}`}
                                                style={{ backgroundImage: `url(${image.url})` }}
                                                aria-label="Product image"
                                                onPointerDown={(event) => {
                                                  event.preventDefault()
                                                  setAssigned((current) => ({ ...current, [variant.id]: image.id }))
                                                }}
                                              />
                                            ))}
                                          </div>
                                        )}
                                      </PopoverContent>
                                    </Popover>
                                    <span>
                                      <span className="block">{variantLabel(variant)}</span>
                                      <span className="text-sm text-muted-foreground">{variant.sku}</span>
                                    </span>
                                    <span className="tabular-nums">{money(Number(variant.price) || 0, business.currency)}</span>
                                  </div>
                                )
                              })}
                            </div>
                            <div className="overflow-x-auto rounded-xl border">
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead className="w-10">
                                      <Checkbox
                                        checked={selectedVariantIds.length === variants.length && variants.length > 0}
                                        onCheckedChange={(checked) =>
                                          setSelectedVariantIds(checked === true ? variants.map((variant) => variant.id) : [])
                                        }
                                        aria-label="Select all variants"
                                      />
                                    </TableHead>
                                    <TableHead>Variant / SKU / Barcode</TableHead>
                                    <TableHead className="w-28">Price</TableHead>
                                    <TableHead className="w-28">Cost</TableHead>
                                    <TableHead className="w-28">Status</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {variantGroups.map(([group, rows]) => {
                                    const collapsed = collapsedGroups.includes(group)
                                    return (
                                      <VariantGroup
                                        key={group}
                                        group={group}
                                        rows={rows}
                                        collapsed={collapsed}
                                        optionsCount={options.length}
                                        selectedVariantIds={selectedVariantIds}
                                        onToggle={() =>
                                          setCollapsedGroups((current) =>
                                            collapsed ? current.filter((item) => item !== group) : [...current, group],
                                          )
                                        }
                                        onSelect={(id, checked) =>
                                          setSelectedVariantIds((current) =>
                                            checked ? [...current, id] : current.filter((item) => item !== id),
                                          )
                                        }
                                        onChange={(next) =>
                                          setVariants((current) => current.map((item) => (item.id === next.id ? next : item)))
                                        }
                                      />
                                    )
                                  })}
                                </TableBody>
                              </Table>
                            </div>
                          </>
                        )}
                      </Section>
                    </>
                  ) : null}

                  {productType === "bundle" ? (
                    <Section title="Bundle items" description="Add products or variants. Selling the bundle deducts stock from these items.">
                      <Field label="Add from catalogue" htmlFor="component-search">
                        <Input
                          id="component-search"
                          placeholder="Search by name, SKU, or barcode"
                          value={componentSearch}
                          onValueChange={(value) => {
                            setComponentSearch(value)
                            setComponentError("")
                          }}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter") return
                            event.preventDefault()
                            if (!componentSearch.trim()) return
                            const product = findByCode(stockable, componentSearch) ?? (searchableComponents.length === 1 ? searchableComponents[0] : undefined)
                            if (!product) {
                              setComponentError(`No product matches ${componentSearch.trim()}.`)
                              event.currentTarget.select()
                              return
                            }
                            if (!addComponent(product)) {
                              setComponentError(`${product.name} is already in this bundle.`)
                              event.currentTarget.select()
                            }
                          }}
                        />
                        {componentError ? (
                          <p role="alert" className="text-xs text-destructive">
                            {componentError}
                          </p>
                        ) : null}
                      </Field>
                      {searchableComponents.slice(0, 8).map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          className="rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted"
                          onClick={() => addComponent(product)}
                        >
                          {product.name} · {product.sku} · {money(Number(product.price), business.currency)}
                        </button>
                      ))}
                      {components.map((component) => (
                        <div key={component.component_id} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_5.5rem_auto]">
                          <div className="text-sm">{component.label}</div>
                          <Input
                            aria-label={`Quantity for ${component.label}`}
                            type="number"
                            min="0.001"
                            step="0.001"
                            value={component.quantity}
                            onValueChange={(value) =>
                              setComponents((current) =>
                                current.map((item) =>
                                  item.component_id === component.component_id ? { ...item, quantity: value } : item,
                                ),
                              )
                            }
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() =>
                              setComponents((current) => current.filter((item) => item.component_id !== component.component_id))
                            }
                          >
                            Remove
                          </Button>
                        </div>
                      ))}
                    </Section>
                  ) : null}

                  <ProductLocationsEditor stores={stores} onChange={setStores} />
                  <Section
                    title="Inventory"
                    description="Track quantity when this product is received and sold."
                    action={<Switch checked={track} onCheckedChange={(checked) => {
                      setTrack(checked)
                      if (!checked) {
                        setTrackImei(false)
                        setTrackExpiry(false)
                      }
                    }} aria-label="Track inventory" />}
                  >
                    {productType === "standard" && track ? (
                      <div className="grid items-start gap-4 sm:grid-cols-2">
                        {electronics ? (
                          <Field label="Track IMEI" htmlFor="create-track-imei">
                            <Switch
                              id="create-track-imei"
                              checked={trackImei}
                              onCheckedChange={setTrackImei}
                              aria-label="Track IMEI"
                            />
                          </Field>
                        ) : null}
                        {foodBeverage ? (
                          <Field label="Track expiry" htmlFor="create-track-expiry">
                            <Switch
                              id="create-track-expiry"
                              checked={trackExpiry}
                              onCheckedChange={setTrackExpiry}
                              aria-label="Track expiry"
                            />
                          </Field>
                        ) : null}
                        <Field label="Opening quantity" htmlFor="create-opening">
                          <Input id="create-opening" type="number" min="0" step="1" value={openingQty} onValueChange={setOpeningQty} />
                        </Field>
                        <Field label="Opening location" htmlFor="create-opening-location">
                          <Select
                            value={openingLocation}
                            items={Object.fromEntries(locations.map((location) => [location.id, location.name]))}
                            onValueChange={(value) => setOpeningLocation(value ?? "")}
                          >
                            <SelectTrigger id="create-opening-location">
                              <SelectValue placeholder="Location" />
                            </SelectTrigger>
                            <SelectContent>
                              {locations.map((location) => (
                                <SelectItem key={location.id} value={location.id}>
                                  {location.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        {electronics && trackImei ? (
                          <Field label="Opening IMEI numbers" htmlFor="create-opening-imei">
                            <textarea
                              id="create-opening-imei"
                              className="min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm"
                              value={openingImeis}
                              onChange={(event) => setOpeningImeis(event.target.value)}
                              placeholder="One IMEI per opening unit"
                            />
                          </Field>
                        ) : null}
                        {foodBeverage && trackExpiry ? (
                          <>
                            <Field label="Opening lot" htmlFor="create-opening-lot">
                              <Input id="create-opening-lot" value={openingLot} onValueChange={setOpeningLot} placeholder="Lot code" />
                            </Field>
                            <Field label="Expiry date" htmlFor="create-opening-expiry">
                              <Input id="create-opening-expiry" type="date" value={openingExpiry} onValueChange={setOpeningExpiry} />
                            </Field>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </Section>
                  <ProductUnitsEditor units={units} onChange={setUnits} />
                  <ProductTaxesEditor taxes={taxes} settingsHref={`/app/${business.slug}/settings/taxes`} onChange={setTaxes} />
                  <Section title="Identifiers">
                    <div className="grid items-start gap-x-4 gap-y-4 sm:grid-cols-2">
                      <Field label="SKU" htmlFor="create-sku">
                        <Input id="create-sku" value={sku} onValueChange={setSku} onKeyDown={stopScanSubmit} />
                      </Field>
                      <Field label="Barcode" htmlFor="create-barcode">
                        <Input id="create-barcode" value={barcode} onValueChange={setBarcode} onKeyDown={stopScanSubmit} placeholder="Scan or type a barcode" />
                      </Field>
                      <p className="-mt-2 text-sm text-muted-foreground sm:col-span-2">If left blank a code will be auto generated.</p>
                      <Field label={`Outlet reorder limit (${baseName})`} htmlFor="create-reorder">
                        <Input id="create-reorder" type="number" min="0" value={reorder} onValueChange={setReorder} />
                      </Field>
                      <Field label={`Company reorder limit (${baseName})`} htmlFor="create-company-reorder">
                        <Input id="create-company-reorder" type="number" min="0" value={companyReorder} onValueChange={setCompanyReorder} />
                      </Field>
                      {capabilities.weight ? (
                        <Field label="Unit weight (g)" htmlFor="create-weight">
                          <Input id="create-weight" type="number" min="0" step="1" value={weightGrams} onValueChange={setWeightGrams} />
                        </Field>
                      ) : null}
                      {capabilities.packSize ? (
                        <Field label="Pack size" htmlFor="create-pack-size">
                          <Input id="create-pack-size" value={packSize} onValueChange={setPackSize} placeholder="e.g. 30 ml" />
                        </Field>
                      ) : null}
                    </div>
                  </Section>
                  <Section title="Images" description={productType === "variable" ? "Upload pictures here, then assign one to each variant." : undefined}>
                    <div className="flex flex-wrap gap-3">
                      {images.map((image) => (
                        <div key={image.id} className="grid gap-1">
                          <div
                            className="size-28 rounded-lg border bg-cover bg-center"
                            style={{ backgroundImage: `url(${image.url})` }}
                            role="img"
                            aria-label="Product image"
                          />
                          <Button type="button" variant="ghost" size="sm" onClick={() => removeLocalImage(image)}>
                            Remove
                          </Button>
                        </div>
                      ))}
                      <label className="grid size-28 cursor-pointer place-items-center rounded-lg border border-dashed text-muted-foreground hover:bg-muted/40">
                        <span className="grid justify-items-center gap-1 text-sm">
                          <Plus className="size-5" />
                          Upload
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="sr-only"
                          onChange={(event) => {
                            const file = event.target.files?.[0]
                            if (file) addLocalImage(file)
                            event.target.value = ""
                          }}
                        />
                      </label>
                    </div>
                  </Section>
                  {productType === "bundle" ? (
                    <ProductPricingFields
                      cost={String(bundleCost)}
                      price={price}
                      taxes={taxes}
                      currency={business.currency}
                      baseName={baseName}
                      costId="create-cost"
                      onCost={() => undefined}
                      onPrice={setPrice}
                      extra={
                        <div className="rounded-lg border p-3 text-sm sm:col-span-2">
                          <div>Item cost {money(bundleCost, business.currency)}</div>
                          <div>Combined retail {money(bundleRetail, business.currency)}</div>
                          <div>Savings {money(Math.max(bundleRetail - (Number(price) || 0), 0), business.currency)}</div>
                        </div>
                      }
                    />
                  ) : (
                    <ProductPricingFields
                      cost={cost}
                      price={price}
                      taxes={taxes}
                      currency={business.currency}
                      baseName={baseName}
                      costId="create-cost"
                      onCost={setCost}
                      onPrice={setPrice}
                    />
                  )}
                </div>
              )}
            </div>
            <SheetFooter className="shrink-0 flex-row gap-2 px-4 py-3">
              <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={pending || loading}>
                {pending ? "Saving…" : "Create product"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Bulk edit {selectedVariantIds.length} variants</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <Field label="Sell price" htmlFor="bulk-price">
              <Input id="bulk-price" value={bulkPrice} placeholder="Leave blank to keep" onValueChange={setBulkPrice} />
            </Field>
            <Field label="Cost" htmlFor="bulk-cost">
              <Input id="bulk-cost" value={bulkCost} placeholder="Leave blank to keep" onValueChange={setBulkCost} />
            </Field>
            <Field label="Status" htmlFor="bulk-status">
              <Select value={bulkStatus} onValueChange={(value) => setBulkStatus(value ?? "active")}>
                <SelectTrigger id="bulk-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={applyBulk}>
              Apply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function VariantGroup({
  group,
  rows,
  collapsed,
  optionsCount,
  selectedVariantIds,
  onToggle,
  onSelect,
  onChange,
}: {
  group: string
  rows: VariantDraft[]
  collapsed: boolean
  optionsCount: number
  selectedVariantIds: string[]
  onToggle: () => void
  onSelect: (id: string, checked: boolean) => void
  onChange: (variant: VariantDraft) => void
}) {
  return (
    <>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableCell />
        <TableCell colSpan={4}>
          <button type="button" className="inline-flex items-center gap-2 text-sm font-medium" onClick={onToggle}>
            <ChevronDown className={cn("size-4 transition-transform", collapsed && "-rotate-90")} />
            {group}
            <span className="font-normal text-muted-foreground">
              {rows.length} {rows.length === 1 ? "variant" : "variants"}
            </span>
          </button>
        </TableCell>
      </TableRow>
      {collapsed
        ? null
        : rows.map((variant) => (
            <TableRow key={variant.id}>
              <TableCell>
                <Checkbox
                  checked={selectedVariantIds.includes(variant.id)}
                  onCheckedChange={(checked) => onSelect(variant.id, checked === true)}
                  aria-label={`Select ${variantLabel(variant)}`}
                />
              </TableCell>
              <TableCell>
                <div className="flex min-w-36 flex-col gap-1">
                <div className="font-medium">{variantLabel(variant, optionsCount > 1)}</div>
                <Input
                  aria-label={`SKU for ${variantLabel(variant)}`}
                  value={variant.sku}
                  onValueChange={(value) => onChange({ ...variant, sku: value })}
                  onKeyDown={stopScanSubmit}
                />
                <Input
                  data-variant-barcode=""
                  aria-label={`Barcode for ${variantLabel(variant)}`}
                  placeholder="Barcode"
                  value={variant.barcode}
                  onValueChange={(value) => onChange({ ...variant, barcode: value })}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return
                    event.preventDefault()
                    const fields = [...document.querySelectorAll<HTMLInputElement>("input[data-variant-barcode]")]
                    const next = fields[fields.indexOf(event.currentTarget) + 1]
                    if (next) {
                      next.focus()
                      next.select()
                    } else {
                      event.currentTarget.select()
                    }
                  }}
                />
                </div>
              </TableCell>
              <TableCell>
                <Input
                  aria-label={`Price for ${variantLabel(variant)}`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={variant.price}
                  onValueChange={(value) => onChange({ ...variant, price: value })}
                />
              </TableCell>
              <TableCell>
                <Input
                  aria-label={`Cost for ${variantLabel(variant)}`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={variant.cost}
                  onValueChange={(value) => onChange({ ...variant, cost: value })}
                />
              </TableCell>
              <TableCell>
                <Select
                  value={variant.status}
                  onValueChange={(value) => onChange({ ...variant, status: value ?? "active" })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </TableCell>
            </TableRow>
          ))}
    </>
  )
}

function OptionEditor({
  option,
  onName,
  onAddValue,
  onRemoveValue,
  onRemove,
}: {
  option: OptionDraft
  onName: (value: string) => void
  onAddValue: (value: string) => void
  onRemoveValue: (value: string) => void
  onRemove: () => void
}) {
  const [draft, setDraft] = useState("")

  function commit() {
    onAddValue(draft)
    setDraft("")
  }

  return (
    <div className="grid gap-3 rounded-xl border p-4">
      <div className="flex items-center gap-2">
        <Input
          aria-label="Option name"
          placeholder="Option name"
          value={option.name}
          onValueChange={onName}
        />
        <Button type="button" variant="ghost" onClick={onRemove}>
          Remove
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {option.values.map((value) => (
          <button
            key={value}
            type="button"
            title={value}
            className="inline-flex h-8 w-24 shrink-0 items-center justify-between gap-1 rounded-lg border px-2 text-sm"
            onClick={() => onRemoveValue(value)}
          >
            <span className="min-w-0 flex-1 truncate text-left">{value}</span>
            <X className="size-3 shrink-0" />
          </button>
        ))}
        <div className="flex min-w-40 flex-1 items-center gap-1">
          <Input
            value={draft}
            placeholder="Add value"
            onValueChange={setDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                commit()
              }
            }}
          />
          <Button type="button" variant="outline" size="icon-sm" onClick={commit} aria-label="Add value">
            <Plus />
          </Button>
        </div>
      </div>
    </div>
  )
}
