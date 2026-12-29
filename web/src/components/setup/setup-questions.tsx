"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Check } from "lucide-react"
import { cn } from "cn"

import { isRetailIndustry } from "@/lib/industries"
import { retailCategoryLabel } from "@/lib/retail-category"
import { createClient } from "@/lib/supabase/client"
import { toast } from "@/components/ui/sonner"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { channelLabel, sells, type SalesChannel, type SetupData } from "@/components/setup/model"
import { createSetupBusiness, createSetupRegister, createSetupStore, ensureSetupInventory } from "@/components/setup/setup-writes"

type QuestionId = "business" | "store-name" | "store-type" | "inventory" | "register"

function setupFocus(data: SetupData | null) {
  const industry = data?.industries.find((row) => isRetailIndustry(row.name)) ?? data?.industries[0] ?? null
  const business = data?.businesses.find((row) => row.industryId === industry?.id) ?? data?.businesses[0] ?? null
  const store = data?.locations.find((row) => sells(row.kind) && (!business || row.businessId === business.id)) ?? null
  const warehouse = store
    ? data?.locations.find((row) => row.id === store.warehouseId) ?? data?.locations.find((row) => row.kind === "warehouse" && row.parentStoreId === store.id) ?? null
    : null
  const register = store ? data?.registers.find((row) => row.locationId === store.id) ?? null : null
  return { industry, business, store, warehouse, register }
}

function CompletedRow({ label, detail }: { label: string; detail: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
        <Check className="size-3" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-emerald-400">{label}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
    </div>
  )
}

export function SetupQuestions({
  data,
  onSaved,
}: {
  data: SetupData | null
  onSaved: () => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const { industry, business, store, warehouse, register } = setupFocus(data)
  const [storeName, setStoreName] = useState("")
  const [storeNamed, setStoreNamed] = useState(false)
  const [businessName, setBusinessName] = useState(data?.company.name ?? "")
  const [registerName, setRegisterName] = useState("")
  const [saving, setSaving] = useState(false)
  const inventoryLock = useRef<string | null>(null)

  useEffect(() => {
    if (!data) return
    setBusinessName((current) => current || data.company.name)
  }, [data])

  useEffect(() => {
    if (store?.name) setRegisterName((current) => current || store.name)
  }, [store?.name])

  const question: QuestionId | null = !data
    ? null
    : !business
      ? "business"
      : !store
        ? storeNamed
          ? "store-type"
          : "store-name"
        : !warehouse
          ? "inventory"
          : !register
            ? "register"
            : null

  useEffect(() => {
    if (!store || warehouse || inventoryLock.current === store.id) return
    inventoryLock.current = store.id
    setSaving(true)
    void ensureSetupInventory(supabase, {
      id: store.id,
      businessId: store.businessId,
      placeId: store.placeId,
      line: store.line,
      isActive: store.isActive,
    }).then((result) => {
      setSaving(false)
      if (result.error) {
        inventoryLock.current = null
        toast.error(result.error.message)
        return
      }
      onSaved()
    })
  }, [onSaved, store, supabase, warehouse])

  async function saveBusiness() {
    if (!data || !industry) return
    const name = businessName.trim()
    if (!name) return
    setSaving(true)
    const error = await createSetupBusiness(supabase, data, name, industry.id)
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Business added.")
    onSaved()
  }

  async function saveStore(channel: SalesChannel) {
    if (!business) return
    const name = storeName.trim()
    if (!name) return
    setSaving(true)
    const result = await createSetupStore(supabase, {
      businessId: business.id,
      name,
      channel,
    })
    setSaving(false)
    if (result.error) {
      toast.error(result.error.message)
      if (result.id) onSaved()
      return
    }
    toast.success("Store added.")
    setStoreName("")
    setStoreNamed(false)
    onSaved()
  }

  async function saveRegister(name: string) {
    if (!store) return
    const trimmed = name.trim()
    if (!trimmed) return
    setSaving(true)
    const error = await createSetupRegister(supabase, store, trimmed)
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Register added.")
    onSaved()
  }

  if (!data) return null

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-3" aria-label="Completed setup">
        {data.company.kind === "personal" ? null : <CompletedRow label="Company" detail={data.company.name} />}
        <CompletedRow label="Industry" detail={industry?.name ?? "Retail"} />
        {isRetailIndustry(industry?.name ?? "Retail") ? (
          <CompletedRow
            label="Category"
            detail={retailCategoryLabel(business?.retailCategory ?? data.company.retailCategory)}
          />
        ) : null}
        {business ? <CompletedRow label="Business" detail={business.name} /> : null}
        {store && warehouse ? (
          <CompletedRow
            label="Store"
            detail={`${store.name} · ${channelLabel(store.channel)}`}
          />
        ) : null}
        {register ? <CompletedRow label="Register" detail={register.name} /> : null}
      </div>

      {question === "business" ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void saveBusiness()
          }}
        >
          <Field>
            <FieldLabel htmlFor="setup-question-business">What&apos;s the name of your business?</FieldLabel>
            <Input
              id="setup-question-business"
              value={businessName}
              autoFocus
              onValueChange={setBusinessName}
            />
          </Field>
          <Button type="submit" disabled={saving || businessName.trim() === ""}>
            {saving ? "Saving…" : "Continue"}
          </Button>
        </form>
      ) : null}

      {question === "store-name" ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            const name = storeName.trim()
            if (!name) return
            setStoreName(name)
            setStoreNamed(true)
          }}
        >
          <Field>
            <FieldLabel htmlFor="setup-question-store">What&apos;s the name of your store?</FieldLabel>
            <Input
              id="setup-question-store"
              value={storeName}
              autoFocus
              onValueChange={setStoreName}
            />
          </Field>
          <Button type="submit" disabled={storeName.trim() === ""}>
            Continue
          </Button>
        </form>
      ) : null}

      {question === "store-type" ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium">Is {storeName} an online store or a physical store?</p>
          <div className="grid gap-2">
            <Button type="button" variant="outline" className="h-auto justify-start px-3 py-3" disabled={saving} onClick={() => void saveStore("physical")}>
              Physical store
            </Button>
            <Button type="button" variant="outline" className="h-auto justify-start px-3 py-3" disabled={saving} onClick={() => void saveStore("online")}>
              Online store
            </Button>
          </div>
          <Button type="button" variant="ghost" disabled={saving} onClick={() => setStoreNamed(false)}>
            Back
          </Button>
        </div>
      ) : null}

      {question === "inventory" ? (
        <p className={cn("text-sm text-muted-foreground")}>{saving ? "Adding inventory for the store…" : "Preparing inventory for the store…"}</p>
      ) : null}

      {question === "register" && store ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void saveRegister(registerName)
          }}
        >
          <Field>
            <FieldLabel htmlFor="setup-question-register">What would you like to name the register?</FieldLabel>
            <Input
              id="setup-question-register"
              value={registerName}
              autoFocus
              onValueChange={setRegisterName}
            />
          </Field>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => {
              setRegisterName(store.name)
              void saveRegister(store.name)
            }}
          >
            Use the store name
          </Button>
          <Button type="submit" disabled={saving || registerName.trim() === ""}>
            {saving ? "Saving…" : "Continue"}
          </Button>
        </form>
      ) : null}
    </div>
  )
}
