"use client"

import { useEffect, useId, useMemo, useState, type ReactNode } from "react"
import Link from "next/link"

import { ImageIcon, Plus } from "lucide-react"

import { buildVariantDrafts, categorySlug, variantLabel, type VariantDraft } from "@/components/products/product-drafts"
import { autoSku } from "@/lib/flow/codes"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/sonner"
import { money } from "@/lib/flow/format"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { randomUUID } from "@/lib/utils"

type Named = { id: string; name: string }
type StoreRow = { id: string; name: string; applicable: boolean }
type UnitRow = { id: string; name: string; factor: string; isBase: boolean; isDefault: boolean }
type TaxRow = {
  id: string
  businessTaxId: string
  name: string
  rate: string
  rateKind: "percent" | "fixed"
  applicable: boolean
}
type ImageRow = { id: string; path: string; url: string; label?: string }
type OptionValue = { id: string; value: string }
type OptionGroup = { id: string; name: string; values: OptionValue[] }
type Sibling = {
  id: string
  sku: string
  price: number
  cost: number
  status: string
  variantKey: string
  label: string
  optionValues: { option: string; value: string }[]
}
type Family = { parentId: string; parentName: string; options: OptionGroup[]; siblings: Sibling[] }
type AddedValue = { optionId: string; value: string }

const TYPE_LABEL: Record<string, string> = {
  standard: "Standard product",
  variant: "Variant",
  variable: "Variable product",
  bundle: "Bundle",
}

export function EditProductSheet({
  productId,
  business,
  supabase,
  onOpenChange,
  onSaved,
}: {
  productId: string | null
  business: BusinessRecord
  supabase: FlowClient
  onOpenChange: (open: boolean) => void
  onSaved: () => Promise<void>
}) {
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [productType, setProductType] = useState("standard")
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [sku, setSku] = useState("")
  const [barcode, setBarcode] = useState("")
  const [track, setTrack] = useState(true)
  const [reorder, setReorder] = useState("0")
  const [companyReorder, setCompanyReorder] = useState("0")
  const [cost, setCost] = useState("0")
  const [price, setPrice] = useState("0")
  const [brands, setBrands] = useState<Named[]>([])
  const [categories, setCategories] = useState<Named[]>([])
  const [suppliers, setSuppliers] = useState<Named[]>([])
  const [brandId, setBrandId] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [supplierId, setSupplierId] = useState("")
  const [stores, setStores] = useState<StoreRow[]>([])
  const [units, setUnits] = useState<UnitRow[]>([])
  const [taxes, setTaxes] = useState<TaxRow[]>([])
  const [images, setImages] = useState<ImageRow[]>([])
  const [assigned, setAssigned] = useState<Record<string, string>>({})
  const [priceOpen, setPriceOpen] = useState(false)
  const [beforeInput, setBeforeInput] = useState("")
  const [afterInput, setAfterInput] = useState("")
  const [focusId, setFocusId] = useState<string | null>(null)
  const [family, setFamily] = useState<Family | null>(null)
  const [addedValues, setAddedValues] = useState<AddedValue[]>([])
  const [optionDrafts, setOptionDrafts] = useState<Record<string, string>>({})
  const editingId = focusId ?? productId

  useEffect(() => {
    if (!editingId) return
    let cancelled = false
    const requestedId = editingId
    void (async () => {
      const [productRes, brandRes, categoryRes, supplierRes, locationRes, placeRes, unitRes, taxRes, catalogRes, imageRes] =
        await Promise.all([
          supabase
            .from("products")
            .select("name, description, sku, barcode, product_type, parent_id, brand_id, category_id, supplier_id, track_inventory, reorder_level, company_reorder_level, cost, price, unit")
            .eq("business_id", business.id)
            .eq("id", editingId)
            .single(),
          supabase.from("brands").select("id, name").eq("business_id", business.id).order("name"),
          supabase.from("categories").select("id, name").eq("business_id", business.id).order("name"),
          supabase.from("suppliers").select("id, name").eq("business_id", business.id).order("name"),
          supabase.from("locations").select("id, name, kind").eq("business_id", business.id).order("name"),
          supabase.from("product_locations").select("location_id, applicable").eq("business_id", business.id).eq("product_id", editingId),
          supabase.from("product_units").select("id, name, factor, is_base, is_default, position").eq("business_id", business.id).eq("product_id", editingId).order("position"),
          supabase.from("product_taxes").select("id, business_tax_id, applicable").eq("business_id", business.id).eq("product_id", editingId),
          supabase.from("business_taxes").select("id, name, rate, rate_kind, default_for_new, position").eq("business_id", business.id).order("position").order("name"),
          supabase.from("product_images").select("id, path").eq("business_id", business.id).eq("product_id", editingId).order("sort_order"),
        ])
      if (cancelled) return
      const error = productRes.error || brandRes.error || categoryRes.error || supplierRes.error || locationRes.error || placeRes.error || unitRes.error || taxRes.error || catalogRes.error || imageRes.error
      if (error || !productRes.data) {
        toast.error(error?.message ?? "Could not load this product.")
        setLoadedFor(requestedId)
        return
      }
      const product = productRes.data
      setProductType(product.product_type)
      setName(product.name)
      setDescription(product.description ?? "")
      setSku(product.sku)
      setBarcode(product.barcode ?? "")
      setTrack(product.track_inventory)
      setReorder(String(product.reorder_level))
      setCompanyReorder(String(product.company_reorder_level))
      setCost(String(product.cost))
      setPrice(String(product.price))
      setBrands(brandRes.data ?? [])
      setCategories(categoryRes.data ?? [])
      setSuppliers(supplierRes.data ?? [])
      setBrandId(product.brand_id ?? "")
      setCategoryId(product.category_id ?? "")
      setSupplierId(product.supplier_id ?? "")
      const applicable = new Map((placeRes.data ?? []).map((row) => [row.location_id, row.applicable]))
      setStores(
        (locationRes.data ?? [])
          .filter((location) => location.kind === "store" || location.kind === "site")
          .map((location) => ({
            id: location.id,
            name: location.name,
            applicable: applicable.get(location.id) ?? true,
          })),
      )
      const loadedUnits = unitRes.data ?? []
      setUnits(
        loadedUnits.length
          ? loadedUnits.map((unit) => ({
              id: unit.id,
              name: unit.name,
              factor: String(unit.factor),
              isBase: unit.is_base,
              isDefault: unit.is_default,
            }))
          : [{ id: randomUUID(), name: product.unit || "each", factor: "1", isBase: true, isDefault: true }],
      )
      const links = new Map((taxRes.data ?? []).filter((tax) => tax.business_tax_id).map((tax) => [tax.business_tax_id as string, tax]))
      setTaxes(
        (catalogRes.data ?? []).map((tax) => {
          const link = links.get(tax.id)
          return {
            id: link?.id ?? tax.id,
            businessTaxId: tax.id,
            name: tax.name,
            rate: String(tax.rate),
            rateKind: tax.rate_kind === "fixed" ? "fixed" : "percent",
            applicable: link ? link.applicable : tax.default_for_new,
          }
        }),
      )
      const toImage = (image: { id: string; path: string }): ImageRow => ({
        id: image.id,
        path: image.path,
        url: supabase.storage.from("product-images").getPublicUrl(image.path).data.publicUrl,
      })
      const familyId = product.product_type === "variant" ? product.parent_id : product.product_type === "variable" ? requestedId : null
      const parentGallery = familyId
        ? await supabase.from("product_images").select("id, path").eq("business_id", business.id).eq("product_id", familyId).order("sort_order")
        : null
      setImages((parentGallery?.data ?? imageRes.data ?? []).map(toImage))
      const familyData = familyId ? await loadFamily(supabase, business.id, familyId) : null
      setFamily(familyData)
      const siblingIds = familyData?.siblings.map((variant) => variant.id) ?? []
      const assignmentRes = siblingIds.length
        ? await supabase.from("product_images").select("product_id, path").eq("business_id", business.id).in("product_id", siblingIds)
        : null
      setAssigned(Object.fromEntries((assignmentRes?.data ?? []).map((row) => [row.product_id, row.path])))
      setAddedValues([])
      setOptionDrafts({})
      setLoadedFor(requestedId)
    })()
    return () => {
      cancelled = true
    }
  }, [business.id, editingId, supabase])

  const loading = editingId !== null && loadedFor !== editingId
  const baseName = units.find((unit) => unit.isBase)?.name || "each"
  const priceQuote = useMemo(() => quotePrice(Number(price) || 0, taxes), [price, taxes])
  const newVariants = useMemo(
    () => (family ? missingVariants(family, addedValues, price, cost) : []),
    [family, addedValues, price, cost],
  )

  function setBase(id: string) {
    setUnits((current) =>
      current.map((unit) => ({
        ...unit,
        isBase: unit.id === id,
        factor: unit.id === id ? "1" : unit.factor,
      })),
    )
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

  async function uploadImage(file: File) {
    const ownerId = family?.parentId ?? editingId
    if (!ownerId) return
    const path = `${business.id}/${ownerId}/${randomUUID()}-${file.name.replace(/[^\w.-]+/g, "-")}`
    const uploaded = await supabase.storage.from("product-images").upload(path, file)
    if (uploaded.error) {
      toast.error(uploaded.error.message)
      return
    }
    const { data, error } = await supabase
      .from("product_images")
      .insert({ business_id: business.id, product_id: ownerId, path, sort_order: images.length, is_primary: images.length === 0 })
      .select("id, path")
      .single()
    if (error) {
      toast.error(error.message)
      return
    }
    setImages((current) => [
      ...current,
      { id: data.id, path: data.path, url: supabase.storage.from("product-images").getPublicUrl(data.path).data.publicUrl },
    ])
  }

  async function removeImage(image: ImageRow) {
    const removed = await supabase.storage.from("product-images").remove([image.path])
    if (removed.error) {
      toast.error(removed.error.message)
      return
    }
    const { error } = await supabase.from("product_images").delete().eq("business_id", business.id).eq("path", image.path)
    if (error) {
      toast.error(error.message)
      return
    }
    setImages((current) => current.filter((item) => item.path !== image.path))
    setAssigned((current) => Object.fromEntries(Object.entries(current).filter(([, path]) => path !== image.path)))
  }

  async function assignImage(variantId: string, image: ImageRow) {
    const cleared = await supabase.from("product_images").delete().eq("business_id", business.id).eq("product_id", variantId)
    if (cleared.error) {
      toast.error(cleared.error.message)
      return
    }
    const inserted = await supabase.from("product_images").insert({
      business_id: business.id,
      product_id: variantId,
      path: image.path,
      sort_order: 0,
      is_primary: true,
    })
    if (inserted.error) {
      toast.error(inserted.error.message)
      return
    }
    setAssigned((current) => ({ ...current, [variantId]: image.path }))
  }

  function addOptionValue(optionId: string) {
    const raw = (optionDrafts[optionId] ?? "").trim()
    if (!raw || !family) return
    const option = family.options.find((item) => item.id === optionId)
    if (!option) return
    const taken =
      option.values.some((value) => value.value.toLowerCase() === raw.toLowerCase()) ||
      addedValues.some((value) => value.optionId === optionId && value.value.toLowerCase() === raw.toLowerCase())
    if (taken) {
      toast.error("That value is already on this option.")
      return
    }
    setAddedValues((current) => [...current, { optionId, value: raw }])
    setOptionDrafts((current) => ({ ...current, [optionId]: "" }))
  }

  async function save() {
    if (!editingId) return
    const nextName = name.trim()
    if (!nextName) {
      toast.error("Product name is required.")
      return
    }
    const namedUnits = units.map((unit) => ({ ...unit, name: unit.name.trim() })).filter((unit) => unit.name)
    if (namedUnits.filter((unit) => unit.isBase).length !== 1) {
      toast.error("Choose one base unit.")
      return
    }
    const namedTaxes = taxes.filter((tax) => tax.businessTaxId && tax.name.trim())
    setPending(true)
    try {
      const nextBrand = brandId || null
      const nextCategory = categoryId || null
      const nextSupplier = supplierId || null
      const base = namedUnits.find((unit) => unit.isBase)!
      const { error } = await supabase
        .from("products")
        .update({
          name: nextName,
          description: description.trim() || null,
          sku: sku.trim() || autoSku(editingId),
          barcode: barcode.trim() || null,
          brand_id: nextBrand,
          category_id: nextCategory,
          supplier_id: nextSupplier,
          track_inventory: track,
          reorder_level: Number(reorder) || 0,
          company_reorder_level: Number(companyReorder) || 0,
          cost: Number(cost) || 0,
          price: Number(price) || 0,
          unit: base.name,
        })
        .eq("id", editingId)
        .eq("business_id", business.id)
      if (error) throw error

      const clearedLocations = await supabase.from("product_locations").delete().eq("product_id", editingId).eq("business_id", business.id)
      if (clearedLocations.error) throw clearedLocations.error
      if (stores.length) {
        const inserted = await supabase.from("product_locations").insert(
          stores.map((store) => ({
            business_id: business.id,
            product_id: editingId,
            location_id: store.id,
            applicable: store.applicable,
          })),
        )
        if (inserted.error) throw inserted.error
      }

      const clearedUnits = await supabase.from("product_units").delete().eq("product_id", editingId).eq("business_id", business.id)
      if (clearedUnits.error) throw clearedUnits.error
      const insertedUnits = await supabase.from("product_units").insert(
        namedUnits.map((unit, index) => ({
          business_id: business.id,
          product_id: editingId,
          name: unit.name,
          factor: unit.isBase ? 1 : Number(unit.factor) || 1,
          is_base: unit.isBase,
          is_default: unit.isDefault,
          position: index,
        })),
      )
      if (insertedUnits.error) throw insertedUnits.error

      const clearedTaxes = await supabase.from("product_taxes").delete().eq("product_id", editingId).eq("business_id", business.id)
      if (clearedTaxes.error) throw clearedTaxes.error
      if (namedTaxes.length) {
        const insertedTaxes = await supabase.from("product_taxes").insert(
          namedTaxes.map((tax, index) => ({
            business_id: business.id,
            product_id: editingId,
            business_tax_id: tax.businessTaxId,
            name: tax.name,
            rate: Number(tax.rate) || 0,
            rate_kind: tax.rateKind,
            applicable: tax.applicable,
            position: index,
          })),
        )
        if (insertedTaxes.error) throw insertedTaxes.error
      }

      if (family && newVariants.length) {
        await createVariants({
          supabase,
          businessId: business.id,
          family,
          addedValues,
          variants: newVariants,
          parentName: productType === "variable" ? nextName : family.parentName,
          description: description.trim() || null,
          brandId: nextBrand,
          categoryId: nextCategory,
          supplierId: nextSupplier,
          unit: base.name,
        })
      }

      toast.success(newVariants.length ? "Product updated. New variants added." : "Product updated.")
      onOpenChange(false)
      await onSaved()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this product.")
    } finally {
      setPending(false)
    }
  }

  return (
    <Sheet open={productId !== null} onOpenChange={onOpenChange}>
      <SheetContent
        overlayClassName="top-12! bottom-0! h-auto! max-h-none!"
        className="top-12! bottom-0! h-auto! max-h-none! w-full gap-0 overflow-hidden sm:max-w-3xl data-[side=right]:sm:max-w-3xl"
        style={{ maxHeight: "none", height: "auto" }}
      >
        <SheetHeader className="shrink-0">
          <SheetTitle className="text-xl">Edit product</SheetTitle>
          <SheetDescription>Update the catalogue record for this stock line.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="px-4 pb-4">
            <FormSkeleton />
          </div>
        ) : (
          <div className="flex flex-col gap-6 px-4 pb-4">
            <div className="w-fit rounded-md border bg-muted/50 px-2 py-1 text-xs font-medium">
              {TYPE_LABEL[productType] ?? productType}
            </div>
            <Section title="Basic information">
              <Field label="Product name" htmlFor="edit-name">
                <Input id="edit-name" value={name} onValueChange={setName} />
              </Field>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <NameChoice
                  label="Brand"
                  placeholder="Enter brand name"
                  value={brandId}
                  options={brands}
                  onSelect={setBrandId}
                  onCreate={(name) => createNamed("brands", name, brands, setBrands, setBrandId)}
                />
                <NameChoice
                  label="Category"
                  placeholder="Enter category name"
                  value={categoryId}
                  options={categories}
                  onSelect={setCategoryId}
                  onCreate={(name) => createNamed("categories", name, categories, setCategories, setCategoryId)}
                />
              </div>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <NameChoice
                  label="Supplier"
                  placeholder="Enter supplier name"
                  value={supplierId}
                  options={suppliers}
                  onSelect={setSupplierId}
                  onCreate={(name) => createNamed("suppliers", name, suppliers, setSuppliers, setSupplierId)}
                />
              </div>
              <Field label="Description" htmlFor="edit-description">
                <Textarea id="edit-description" value={description} onChange={(event) => setDescription(event.target.value)} />
              </Field>
            </Section>
            {family ? (
              <Section
                title="Variants"
                description={`${family.parentName} · ${family.siblings.length} combination${family.siblings.length === 1 ? "" : "s"}`}
              >
                {family.options.map((option) => {
                  const pending = addedValues.filter((value) => value.optionId === option.id)
                  return (
                    <div key={option.id} className="grid gap-2">
                      <span className="text-sm font-medium">{option.name}</span>
                      <div className="flex flex-wrap gap-2">
                        {option.values.map((value) => (
                          <span key={value.id} className="rounded-full border px-2.5 py-1 text-sm">
                            {value.value}
                          </span>
                        ))}
                        {pending.map((value) => (
                          <button
                            key={value.value}
                            type="button"
                            className="rounded-full border border-dashed px-2.5 py-1 text-sm"
                            onClick={() =>
                              setAddedValues((current) =>
                                current.filter((item) => !(item.optionId === option.id && item.value === value.value)),
                              )
                            }
                          >
                            {value.value} · remove
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <Input
                          value={optionDrafts[option.id] ?? ""}
                          placeholder={`Add ${option.name.toLowerCase()}`}
                          onValueChange={(value) => setOptionDrafts((current) => ({ ...current, [option.id]: value }))}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault()
                              addOptionValue(option.id)
                            }
                          }}
                        />
                        <Button type="button" variant="outline" onClick={() => addOptionValue(option.id)}>
                          Add
                        </Button>
                      </div>
                    </div>
                  )
                })}
                <div className="grid gap-2">
                  {family.siblings.map((variant) => {
                    const chosen = images.find((image) => image.path === assigned[variant.id])
                    return (
                      <div
                        key={variant.id}
                        className={`grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-md border px-3 py-2 ${variant.id === editingId ? "border-primary bg-muted/40" : ""}`}
                      >
                        <Popover>
                          <PopoverTrigger
                            render={
                              <button
                                type="button"
                                className="size-10 overflow-hidden rounded-md border bg-muted bg-cover bg-center"
                                style={chosen ? { backgroundImage: `url(${chosen.url})` } : undefined}
                                aria-label={`Assign image to ${variant.label}`}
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
                                    className={`size-14 rounded-md border bg-cover bg-center ${chosen?.path === image.path ? "border-primary" : ""}`}
                                    style={{ backgroundImage: `url(${image.url})` }}
                                    aria-label={image.label ?? "Product image"}
                                    onPointerDown={(event) => {
                                      event.preventDefault()
                                      void assignImage(variant.id, image)
                                    }}
                                  />
                                ))}
                              </div>
                            )}
                          </PopoverContent>
                        </Popover>
                        <button
                          type="button"
                          className="text-left"
                          onClick={() => {
                            if (variant.id === editingId) return
                            if (addedValues.length) {
                              toast.error("Update the product to create the new variants first.")
                              return
                            }
                            setFocusId(variant.id)
                          }}
                        >
                          <span className="block">{variant.label}</span>
                          <span className="text-sm text-muted-foreground">{variant.sku}</span>
                        </button>
                        <span className="tabular-nums">{money(variant.price, business.currency)}</span>
                      </div>
                    )
                  })}
                  {newVariants.map((variant) => (
                    <div key={variant.variant_key} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-md border border-dashed px-3 py-2">
                      <span>
                        <span className="block">{variantLabel(variant)}</span>
                        <span className="text-sm text-muted-foreground">New · created when you update</span>
                      </span>
                      <span className="tabular-nums">{money(Number(variant.price) || 0, business.currency)}</span>
                    </div>
                  ))}
                </div>
              </Section>
            ) : null}
            <Section title="Product locations" description="The product can only be sold at locations marked applicable.">
              {stores.map((store) => (
                <div key={store.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                  <span>{store.name}</span>
                  <span className="flex items-center gap-2 text-sm">
                    {store.applicable ? "Yes" : "No"}
                    <Switch
                      checked={store.applicable}
                      onCheckedChange={(checked) =>
                        setStores((current) => current.map((item) => (item.id === store.id ? { ...item, applicable: checked } : item)))
                      }
                      aria-label={`${store.name} applicable`}
                    />
                  </span>
                </div>
              ))}
            </Section>
            <Section
              title="Inventory"
              description="Track quantity when this product is received and sold."
              action={<Switch checked={track} onCheckedChange={setTrack} aria-label="Track inventory" />}
            />
            <Section title="Units of measurement">
              {units.map((unit) => (
                <div key={unit.id} className="grid gap-2 rounded-md border p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input value={unit.name} onValueChange={(value) => setUnits((current) => current.map((item) => (item.id === unit.id ? { ...item, name: value } : item)))} placeholder="Name" />
                    <Input
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={unit.factor}
                      disabled={unit.isBase}
                      onValueChange={(value) => setUnits((current) => current.map((item) => (item.id === unit.id ? { ...item, factor: value } : item)))}
                      placeholder="Factor"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">1 {unit.name || "unit"} = {unit.isBase ? "1" : unit.factor || "0"} {baseName}</p>
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <label className="flex items-center gap-2">
                      <input type="radio" name="base-unit" checked={unit.isBase} onChange={() => setBase(unit.id)} />
                      Base unit
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={unit.isDefault}
                        onChange={(event) =>
                          setUnits((current) =>
                            current.map((item) => ({
                              ...item,
                              isDefault: item.id === unit.id ? event.target.checked : event.target.checked ? false : item.isDefault,
                            })),
                          )
                        }
                      />
                      Default unit
                    </label>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setUnits((current) => current.filter((item) => item.id !== unit.id))}>
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                onClick={() => setUnits((current) => [...current, { id: randomUUID(), name: "", factor: "1", isBase: current.length === 0, isDefault: false }])}
              >
                Add unit
              </Button>
            </Section>
            <Section title="Product taxes" description="Rates from Business settings. Toggle the ones that apply to this product.">
              {taxes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No taxes yet.{" "}
                  <Link href={`/app/${business.slug}/settings/taxes`} className="text-foreground underline-offset-4 hover:underline">
                    Add them in Business settings
                  </Link>
                  .
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Rate</TableHead>
                      <TableHead>Applicable</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {taxes.map((tax) => (
                      <TableRow key={tax.businessTaxId}>
                        <TableCell>{tax.name}</TableCell>
                        <TableCell>
                          <div>{tax.rateKind === "percent" ? `${Number(tax.rate) || 0}%` : Number(tax.rate).toFixed(2)}</div>
                          <div className="text-xs text-muted-foreground">{tax.rateKind === "percent" ? "percent" : "fixed quantity"}</div>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center gap-2">
                            {tax.applicable ? "Yes" : "No"}
                            <Switch
                              checked={tax.applicable}
                              onCheckedChange={(checked) =>
                                setTaxes((current) => current.map((item) => (item.businessTaxId === tax.businessTaxId ? { ...item, applicable: checked } : item)))
                              }
                              aria-label={`${tax.name} applicable`}
                            />
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Section>
            <Section title="Identifiers">
              <div className="grid items-start gap-x-4 gap-y-4 sm:grid-cols-2">
                <Field label="SKU" htmlFor="edit-sku">
                  <Input id="edit-sku" value={sku} onValueChange={setSku} />
                </Field>
                <Field label="Barcode" htmlFor="edit-barcode">
                  <Input id="edit-barcode" value={barcode} onValueChange={setBarcode} />
                </Field>
                <p className="-mt-2 text-sm text-muted-foreground sm:col-span-2">If left blank a code will be auto generated.</p>
                <Field label={`Outlet reorder limit (${baseName})`} htmlFor="edit-reorder">
                  <Input id="edit-reorder" type="number" min="0" value={reorder} onValueChange={setReorder} />
                </Field>
                <Field label={`Company reorder limit (${baseName})`} htmlFor="edit-company-reorder">
                  <Input id="edit-company-reorder" type="number" min="0" value={companyReorder} onValueChange={setCompanyReorder} />
                </Field>
              </div>
            </Section>
            <Section title="Images" description={family ? "Upload pictures here, then assign one to each variant." : undefined}>
              <div className="flex flex-wrap gap-3">
                {images.map((image) => (
                  <div key={image.id} className="grid gap-1">
                    <div
                      className="size-28 rounded-lg border bg-cover bg-center"
                      style={{ backgroundImage: `url(${image.url})` }}
                      role="img"
                      aria-label={image.label ?? "Product image"}
                    />
                    {image.label ? <span className="text-center text-xs text-muted-foreground">{image.label}</span> : null}
                    <Button type="button" variant="ghost" size="sm" onClick={() => void removeImage(image)}>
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
                      if (file) void uploadImage(file)
                      event.target.value = ""
                    }}
                  />
                </label>
              </div>
            </Section>
            <Section title="Pricing">
              <div className="grid items-start gap-x-4 gap-y-4 sm:grid-cols-2">
                <div className="grid content-start gap-1.5">
                  <Label htmlFor="edit-cost">Standard cost price for 1 {baseName}</Label>
                  <Input id="edit-cost" type="number" min="0" step="0.01" value={cost} onValueChange={setCost} />
                </div>
                <Popover
                  open={priceOpen}
                  onOpenChange={(open) => {
                    if (open) {
                      setBeforeInput(price)
                      setAfterInput(trimNumber(priceQuote.after))
                    }
                    setPriceOpen(open)
                  }}
                >
                  <div className="grid content-start gap-1.5">
                    <Label>Sales price for 1 {baseName}</Label>
                    <PopoverTrigger
                      render={<button type="button" className="grid w-full grid-cols-2 rounded-lg border bg-muted/40 px-3 py-3 text-center" />}
                    >
                      <span>
                        <span className="block text-base tabular-nums">{money(Number(price) || 0, business.currency)}</span>
                        <span className="text-xs tracking-wide text-muted-foreground">Before tax</span>
                      </span>
                      <span>
                        <span className="block text-base tabular-nums">{money(priceQuote.after, business.currency)}</span>
                        <span className="text-xs tracking-wide text-muted-foreground">After tax</span>
                      </span>
                    </PopoverTrigger>
                  </div>
                  <PopoverContent side="top" align="center" sideOffset={10} className="relative w-80 gap-3 p-4">
                    <p className="font-medium">Set price</p>
                    <Field label="Price" htmlFor="price-before">
                      <Input
                        id="price-before"
                        type="number"
                        min="0"
                        step="0.01"
                        value={beforeInput}
                        onValueChange={(value) => {
                          setBeforeInput(value)
                          const next = Number(value)
                          if (!Number.isFinite(next)) return
                          setPrice(value)
                          setAfterInput(trimNumber(quotePrice(next, taxes).after))
                        }}
                      />
                      <p className="text-sm text-muted-foreground">Enter the price before tax.</p>
                    </Field>
                    <Field label="Price inc. tax" htmlFor="price-after">
                      <Input
                        id="price-after"
                        type="number"
                        min="0"
                        step="0.01"
                        value={afterInput}
                        onValueChange={(value) => {
                          setAfterInput(value)
                          const next = Number(value)
                          if (!Number.isFinite(next)) return
                          const before = priceBeforeTax(next, taxes)
                          setPrice(trimNumber(before))
                          setBeforeInput(trimNumber(before))
                        }}
                      />
                      <p className="text-sm text-muted-foreground">Enter the final price after tax.</p>
                    </Field>
                    <Field label="Taxes" htmlFor="price-tax">
                      <Input id="price-tax" value={trimNumber(priceQuote.taxTotal)} readOnly />
                      <div className="text-sm text-muted-foreground">
                        {priceQuote.lines.length === 0
                          ? "No applicable taxes."
                          : priceQuote.lines.map((line) => (
                              <div key={line.id}>{taxLine(line)}</div>
                            ))}
                      </div>
                    </Field>
                    <div className="grid grid-cols-2 rounded-lg border px-3 py-3 text-center">
                      <span>
                        <span className="block text-base tabular-nums">{money(Number(price) || 0, business.currency)}</span>
                        <span className="text-xs tracking-wide text-muted-foreground">Before tax</span>
                      </span>
                      <span>
                        <span className="block text-base tabular-nums">{money(priceQuote.after, business.currency)}</span>
                        <span className="text-xs tracking-wide text-muted-foreground">After tax</span>
                      </span>
                    </div>
                    <span aria-hidden className="absolute top-full left-1/2 -translate-x-1/2 border-x-8 border-t-8 border-x-transparent border-t-popover" />
                  </PopoverContent>
                </Popover>
                <p className="-mt-2 text-sm text-muted-foreground sm:col-span-2">A separate weighted average cost will be tracked per location.</p>
              </div>
            </Section>
          </div>
        )}
        </div>
        <SheetFooter className="shrink-0 flex-row gap-2 px-4 py-3">
          <Button type="button" variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" className="flex-1" disabled={pending || loading} onClick={() => void save()}>
            {pending ? "Saving…" : "Update product"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

async function loadFamily(supabase: FlowClient, businessId: string, parentId: string): Promise<Family | null> {
  const [parentRes, optionRes, childRes] = await Promise.all([
    supabase.from("products").select("name").eq("business_id", businessId).eq("id", parentId).single(),
    supabase.from("product_options").select("id, name, position").eq("business_id", businessId).eq("product_id", parentId).order("position"),
    supabase.from("products").select("id, sku, name, price, cost, status, variant_key").eq("business_id", businessId).eq("parent_id", parentId).order("name"),
  ])
  if (parentRes.error || optionRes.error || childRes.error || !parentRes.data) {
    toast.error(parentRes.error?.message ?? optionRes.error?.message ?? childRes.error?.message ?? "Could not load variants.")
    return null
  }
  const optionRows = optionRes.data ?? []
  const childRows = childRes.data ?? []
  const optionIds = optionRows.map((option) => option.id)
  const childIds = childRows.map((child) => child.id)
  const [valueRes, linkRes] = await Promise.all([
    optionIds.length
      ? supabase.from("product_option_values").select("id, option_id, value, position").eq("business_id", businessId).in("option_id", optionIds).order("position")
      : Promise.resolve({ data: [], error: null }),
    childIds.length
      ? supabase.from("product_variant_values").select("variant_id, option_id, option_value_id").eq("business_id", businessId).in("variant_id", childIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (valueRes.error || linkRes.error) {
    toast.error(valueRes.error?.message ?? linkRes.error?.message ?? "Could not load variants.")
    return null
  }
  const options: OptionGroup[] = optionRows.map((option) => ({
    id: option.id,
    name: option.name,
    values: (valueRes.data ?? [])
      .filter((value) => value.option_id === option.id)
      .map((value) => ({ id: value.id, value: value.value })),
  }))
  const valueById = new Map((valueRes.data ?? []).map((value) => [value.id, value.value]))
  const links = linkRes.data ?? []
  const siblings: Sibling[] = childRows.map((child) => {
    const optionValues = options.flatMap((option) => {
      const link = links.find((item) => item.variant_id === child.id && item.option_id === option.id)
      const value = link ? valueById.get(link.option_value_id) : undefined
      return value ? [{ option: option.name, value }] : []
    })
    const label = optionValues.map((item) => item.value).join(" / ") || child.name
    return {
      id: child.id,
      sku: child.sku,
      price: Number(child.price),
      cost: Number(child.cost),
      status: child.status,
      variantKey: child.variant_key ?? "",
      label,
      optionValues,
    }
  })
  siblings.sort((a, b) => a.label.localeCompare(b.label))
  return { parentId, parentName: parentRes.data.name, options, siblings }
}

function missingVariants(family: Family, added: AddedValue[], fallbackPrice: string, fallbackCost: string) {
  if (added.length === 0) return []
  const groups = family.options.map((option) => ({
    name: option.name,
    values: [
      ...option.values.map((value) => value.value),
      ...added.filter((value) => value.optionId === option.id).map((value) => value.value),
    ],
  }))
  const prior: VariantDraft[] = family.siblings.map((sibling) => ({
    id: sibling.id,
    sku: sibling.sku,
    barcode: "",
    price: String(sibling.price),
    cost: String(sibling.cost),
    status: sibling.status,
    variant_key: sibling.variantKey,
    option_values: sibling.optionValues,
    image_path: "",
  }))
  const existing = new Set(family.siblings.map((sibling) => sibling.variantKey))
  return buildVariantDrafts(groups, prior, fallbackPrice, fallbackCost).filter((variant) => !existing.has(variant.variant_key))
}

async function createVariants({
  supabase,
  businessId,
  family,
  addedValues,
  variants,
  parentName,
  description,
  brandId,
  categoryId,
  supplierId,
  unit,
}: {
  supabase: FlowClient
  businessId: string
  family: Family
  addedValues: AddedValue[]
  variants: VariantDraft[]
  parentName: string
  description: string | null
  brandId: string | null
  categoryId: string | null
  supplierId: string | null
  unit: string
}) {
  const valueIds = new Map<string, string>()
  for (const option of family.options) {
    for (const value of option.values) valueIds.set(`${option.name.toLowerCase()}=${value.value.toLowerCase()}`, value.id)
  }
  for (const added of addedValues) {
    const option = family.options.find((item) => item.id === added.optionId)
    if (!option) continue
    const key = `${option.name.toLowerCase()}=${added.value.toLowerCase()}`
    if (valueIds.has(key)) continue
    const inserted = await supabase
      .from("product_option_values")
      .insert({
        business_id: businessId,
        option_id: option.id,
        value: added.value,
        position: option.values.length + addedValues.filter((item) => item.optionId === option.id).indexOf(added) + 1,
      })
      .select("id")
      .single()
    if (inserted.error) throw inserted.error
    valueIds.set(key, inserted.data.id)
  }

  const rows = variants.map((variant) => ({
    id: variant.id,
    business_id: businessId,
    parent_id: family.parentId,
    product_type: "variant",
    name: `${parentName} — ${variantLabel(variant)}`,
    sku: variant.sku.trim() || autoSku(variant.id),
    description,
    price: Number(variant.price) || 0,
    cost: Number(variant.cost) || 0,
    brand_id: brandId,
    category_id: categoryId,
    supplier_id: supplierId,
    unit,
    variant_key: variant.variant_key,
    track_inventory: true,
    status: "active",
    tax_mode: "inherit",
  }))
  const inserted = await supabase.from("products").insert(rows)
  if (inserted.error) throw inserted.error

  const links = variants.flatMap((variant) =>
    variant.option_values.map((item) => {
      const option = family.options.find((option) => option.name.toLowerCase() === item.option.toLowerCase())
      const valueId = valueIds.get(`${item.option.toLowerCase()}=${item.value.toLowerCase()}`)
      if (!option || !valueId) throw new Error(`Variant option ${item.option} = ${item.value} is missing.`)
      return {
        business_id: businessId,
        variant_id: variant.id,
        option_id: option.id,
        option_value_id: valueId,
      }
    }),
  )
  const linked = await supabase.from("product_variant_values").insert(links)
  if (linked.error) throw linked.error
}

function quotePrice(selling: number, taxes: TaxRow[]) {
  const lines = taxes
    .filter((tax) => tax.applicable)
    .map((tax) => {
      const rate = Number(tax.rate) || 0
      return {
        id: tax.id,
        name: tax.name || "Tax",
        rateKind: tax.rateKind,
        rate,
        amount: tax.rateKind === "percent" ? (selling * rate) / 100 : rate,
      }
    })
  const percent = lines.filter((line) => line.rateKind === "percent").reduce((sum, line) => sum + line.rate, 0)
  const fixed = lines.filter((line) => line.rateKind === "fixed").reduce((sum, line) => sum + line.rate, 0)
  const after = selling * (1 + percent / 100) + fixed
  return { lines, percent, fixed, after, taxTotal: after - selling }
}

function taxLine(line: { name: string; rateKind: "percent" | "fixed"; rate: number; amount: number }) {
  const amount = (Math.round(line.amount * 100) / 100).toFixed(2)
  if (line.rateKind === "percent" && !line.name.includes("@")) return `${line.name} @ ${line.rate}% ${amount}`
  return `${line.name} ${amount}`
}

function priceBeforeTax(after: number, taxes: TaxRow[]) {
  const quote = quotePrice(0, taxes)
  const divisor = 1 + quote.percent / 100
  if (divisor === 0) return 0
  return Math.max(0, (after - quote.fixed) / divisor)
}

function trimNumber(value: number) {
  if (!Number.isFinite(value)) return ""
  return String(Math.round(value * 1_000_000) / 1_000_000)
}

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string
  description?: string
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <Card className="overflow-visible">
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      {children ? <CardContent className="grid gap-3">{children}</CardContent> : null}
    </Card>
  )
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}

function NameChoice({
  label,
  placeholder,
  value,
  options,
  onSelect,
  onCreate,
}: {
  label: string
  placeholder: string
  value: string
  options: Named[]
  onSelect: (value: string) => void
  onCreate: (name: string) => Promise<boolean>
}) {
  const nameId = useId()
  const selected = options.find((option) => option.id === value)?.name ?? ""
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState("")
  const [createOpen, setCreateOpen] = useState(false)
  const [draft, setDraft] = useState("")
  const [creating, setCreating] = useState(false)
  const shown = editing ? query : selected
  const needle = query.trim().toLowerCase()
  const matches = needle ? options.filter((option) => option.name.toLowerCase().includes(needle)) : []

  function choose(option: Named) {
    onSelect(option.id)
    setQuery("")
    setEditing(false)
  }

  async function submitCreate() {
    const next = draft.trim()
    if (!next || creating) return
    setCreating(true)
    const created = await onCreate(next)
    setCreating(false)
    if (!created) return
    setCreateOpen(false)
    setDraft("")
    setQuery("")
    setEditing(false)
  }

  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <div className="relative">
        <Input
          value={shown}
          placeholder={placeholder}
          className="pr-8"
          onFocus={() => {
            setEditing(true)
            setQuery(selected)
          }}
          onBlur={() => {
            window.setTimeout(() => setEditing(false), 120)
          }}
          onValueChange={(next) => {
            setQuery(next)
            if (!next.trim()) onSelect("")
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          className="absolute top-1/2 right-1 -translate-y-1/2"
          aria-label={`Add ${label.toLowerCase()}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setDraft("")
            setCreateOpen(true)
            setEditing(false)
          }}
        >
          <Plus />
        </Button>
        {editing && matches.length > 0 ? (
          <div className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-md">
            {matches.map((option) => (
              <button
                key={option.id}
                type="button"
                className="flex w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option)}
              >
                {option.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent overlayClassName="z-[80]" className="z-[80] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create {label}</DialogTitle>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void submitCreate()
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor={nameId}>
                <span className="text-destructive">*</span> Name
              </Label>
              <Input id={nameId} value={draft} onValueChange={setDraft} autoFocus />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating || !draft.trim()}>
                {creating ? "Creating…" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
