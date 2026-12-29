"use client"

import { useEffect, useMemo, useState } from "react"

import { ImageIcon, Plus } from "lucide-react"

import { buildVariantDrafts, categorySlug, variantLabel, type VariantDraft } from "@/components/products/product-drafts"
import {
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
import { autoSku } from "@/lib/flow/codes"
import { stopScanSubmit } from "@/lib/scan"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Input } from "@/components/ui/input"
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
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/sonner"
import { money } from "@/lib/flow/format"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { removeUnreferencedProductImages, signProductImageUrl, signProductImageUrls } from "@/lib/storage"
import { randomUUID } from "@/lib/utils"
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
      const familyId = product.product_type === "variant" ? product.parent_id : product.product_type === "variable" ? requestedId : null
      const parentGallery = familyId
        ? await supabase.from("product_images").select("id, path").eq("business_id", business.id).eq("product_id", familyId).order("sort_order")
        : null
      const gallery = parentGallery?.data ?? imageRes.data ?? []
      let signed = new Map<string, string>()
      try {
        signed = await signProductImageUrls(supabase, gallery.map((image) => image.path))
      } catch (signError) {
        toast.error(signError instanceof Error ? signError.message : "Could not load product images.")
      }
      setImages(gallery.map((image) => ({ id: image.id, path: image.path, url: signed.get(image.path) ?? "" })))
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
  const newVariants = useMemo(
    () => (family ? missingVariants(family, addedValues, price, cost) : []),
    [family, addedValues, price, cost],
  )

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
    const uploaded = await supabase.storage.from("product-images").upload(path, file, { contentType: file.type })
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
      await supabase.storage.from("product-images").remove([path])
      toast.error(error.message)
      return
    }
    let url = ""
    try {
      url = await signProductImageUrl(supabase, data.path)
    } catch (signError) {
      toast.error(signError instanceof Error ? signError.message : "Could not load that image.")
    }
    setImages((current) => [
      ...current,
      { id: data.id, path: data.path, url },
    ])
  }

  async function removeImage(image: ImageRow) {
    const { error } = await supabase.from("product_images").delete().eq("business_id", business.id).eq("path", image.path)
    if (error) {
      toast.error(error.message)
      return
    }
    try {
      await removeUnreferencedProductImages(supabase, business.id, [image.path])
    } catch (removeError) {
      toast.error(removeError instanceof Error ? removeError.message : "Could not remove that image.")
      return
    }
    setImages((current) => current.filter((item) => item.path !== image.path))
    setAssigned((current) => Object.fromEntries(Object.entries(current).filter(([, path]) => path !== image.path)))
  }

  async function assignImage(variantId: string, image: ImageRow) {
    const previous = assigned[variantId]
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
    if (previous && previous !== image.path) {
      try {
        await removeUnreferencedProductImages(supabase, business.id, [previous])
      } catch (removeError) {
        toast.error(removeError instanceof Error ? removeError.message : "Could not remove that image.")
      }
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
        overlayClassName="top-12! bottom-0! h-auto! max-h-none! z-[55]!"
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
            <ProductLocationsEditor stores={stores} onChange={setStores} />
            <Section
              title="Inventory"
              description="Track quantity when this product is received and sold."
              action={<Switch checked={track} onCheckedChange={setTrack} aria-label="Track inventory" />}
            />
            <ProductUnitsEditor units={units} onChange={setUnits} />
            <ProductTaxesEditor taxes={taxes} settingsHref={`/app/${business.slug}/settings/taxes`} onChange={setTaxes} />
            <Section title="Identifiers">
              <div className="grid items-start gap-x-4 gap-y-4 sm:grid-cols-2">
                <Field label="SKU" htmlFor="edit-sku">
                  <Input id="edit-sku" value={sku} onValueChange={setSku} onKeyDown={stopScanSubmit} />
                </Field>
                <Field label="Barcode" htmlFor="edit-barcode">
                  <Input id="edit-barcode" value={barcode} onValueChange={setBarcode} onKeyDown={stopScanSubmit} placeholder="Scan or type a barcode" />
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
            <ProductPricingFields
              cost={cost}
              price={price}
              taxes={taxes}
              currency={business.currency}
              baseName={baseName}
              costId="edit-cost"
              onCost={setCost}
              onPrice={setPrice}
            />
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
