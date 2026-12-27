"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { FormSkeleton, useListReady } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { useBusiness } from "@/lib/flow/use-business"

type LocationRow = {
  id: string
  name: string
  kind: string
  parent_store_id: string | null
  stock_warehouse_id: string | null
}

function registerTitle(row: { name: string; location_id: string }, locations: LocationRow[]) {
  return locations.find((location) => location.id === row.location_id)?.name ?? row.name
}

function stockWarehouseId(locations: LocationRow[], storeId: string) {
  const attached = locations.find((row) => row.kind === "warehouse" && row.parent_store_id === storeId)
  if (attached) return attached.id
  return locations.find((row) => row.id === storeId)?.stock_warehouse_id ?? null
}

type RegisterRow = {
  id: string
  name: string
  location_id: string
  warehouse_id: string
  status: string
}

export function RegistersDesk({ businessKey }: { businessKey: string }) {
  const { supabase, business, ready, error: loadError } = useBusiness(businessKey)
  const { ready: listReady, markReady } = useListReady(business?.id)
  const canManage = useCanManage(supabase, business?.id ?? null)
  const [locations, setLocations] = useState<LocationRow[]>([])
  const [registers, setRegisters] = useState<RegisterRow[]>([])
  const [name, setName] = useState("Location")
  const [storeId, setStoreId] = useState("")
  const [saving, setSaving] = useState(false)
  const [sellBelowZero, setSellBelowZero] = useState(false)
  const [acceptCash, setAcceptCash] = useState(true)
  const [acceptCard, setAcceptCard] = useState(true)
  const [acceptBank, setAcceptBank] = useState(true)
  const [savingSelling, setSavingSelling] = useState(false)

  const load = useCallback(async () => {
    if (!business) return
    try {
    const [locationRes, registerRes, settingsRes] = await Promise.all([
      supabase
        .from("locations")
        .select("id, name, kind, parent_store_id, stock_warehouse_id")
        .eq("business_id", business.id)
        .order("name"),
      supabase
        .from("registers")
        .select("id, name, location_id, warehouse_id, status")
        .eq("business_id", business.id)
        .order("name"),
      supabase
        .from("business_settings")
        .select("sell_below_zero, accept_cash, accept_card, accept_bank_transfer")
        .eq("business_id", business.id)
        .maybeSingle(),
    ])
    if (locationRes.error || registerRes.error || settingsRes.error) {
      toast.error(locationRes.error?.message ?? registerRes.error?.message ?? settingsRes.error?.message ?? "Couldn't load registers.")
      return
    }
    setSellBelowZero(settingsRes.data?.sell_below_zero ?? false)
    setAcceptCash(settingsRes.data?.accept_cash ?? true)
    setAcceptCard(settingsRes.data?.accept_card ?? true)
    setAcceptBank(settingsRes.data?.accept_bank_transfer ?? true)
    const places = locationRes.data ?? []
    setLocations(places)
    setRegisters(registerRes.data ?? [])
    setStoreId(
      (current) =>
        current ||
        places.find((place) => (place.kind === "store" || place.kind === "site") && stockWarehouseId(places, place.id))?.id ||
        "",
    )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load registers.")
    } finally {
      markReady()
    }
  }, [business, markReady, supabase])

  useEffect(() => {
    if (!business) {
      if (ready) markReady()
      return
    }
    void load()
  }, [business, load, markReady, ready])

  const placeName = useMemo(() => {
    return (id: string) => {
      const location = locations.find((row) => row.id === id)
      if (!location) return "Location"
      if (location.parent_store_id) return locations.find((row) => row.id === location.parent_store_id)?.name ?? location.name
      return location.name
    }
  }, [locations])
  const stores = locations.filter((location) => location.kind === "store" || location.kind === "site")
  const storeItems = Object.fromEntries(stores.map((location) => [location.id, location.name]))
  const selectedStore = stores.find((location) => location.id === storeId) ?? null
  const warehouseId = selectedStore ? stockWarehouseId(locations, selectedStore.id) ?? "" : ""
  const storeHasRegister = registers.some((row) => row.location_id === storeId)

  async function saveSelling() {
    if (!business) return
    setSavingSelling(true)
    const { error } = await supabase
      .from("business_settings")
      .update({
        sell_below_zero: sellBelowZero,
        accept_cash: acceptCash,
        accept_card: acceptCard,
        accept_bank_transfer: acceptBank,
      })
      .eq("business_id", business.id)
    setSavingSelling(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Selling saved.")
  }

  async function saveRegister() {
    const nextName = name.trim() || "Location"
    if (!business || !nextName || !storeId || !warehouseId) return
    setSaving(true)
    const { error } = await supabase
      .from("registers")
      .insert({ business_id: business.id, name: nextName, location_id: storeId, warehouse_id: warehouseId })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    setName("Location")
    toast.success("Register saved.")
    await load()
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-medium tracking-tight">Registers</h1>
        <p className="text-sm text-muted-foreground">
          {business ? `${business.name}. Tills, accepted payments, and sales when stock is short.` : "Tills, accepted payments, and sales when stock is short."}
        </p>
      </div>
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}
      <Card>
        <CardHeader>
          <CardTitle>Selling</CardTitle>
          <CardDescription>These apply at every till.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel htmlFor="sell-below-zero">Allow sales when stock is short</FieldLabel>
              <Switch id="sell-below-zero" checked={sellBelowZero} disabled={!canManage} onCheckedChange={setSellBelowZero} />
            </div>
          </Field>
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel htmlFor="accept-cash">Cash</FieldLabel>
              <Switch id="accept-cash" checked={acceptCash} disabled={!canManage} onCheckedChange={setAcceptCash} />
            </div>
          </Field>
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel htmlFor="accept-card">Card</FieldLabel>
              <Switch id="accept-card" checked={acceptCard} disabled={!canManage} onCheckedChange={setAcceptCard} />
            </div>
          </Field>
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel htmlFor="accept-bank">Bank transfer</FieldLabel>
              <Switch id="accept-bank" checked={acceptBank} disabled={!canManage} onCheckedChange={setAcceptBank} />
            </div>
          </Field>
        </CardContent>
        <CardFooter>
          <Button type="button" disabled={!ready || !business || savingSelling || !canManage} onClick={() => void saveSelling()}>
            {savingSelling ? "Saving…" : "Save selling"}
          </Button>
        </CardFooter>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Add register</CardTitle>
          <CardDescription>The till sells stock from the store’s inventory.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {!listReady ? <FormSkeleton sections={1} /> : null}
          {listReady && stores.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add a store and inventory in Locations before adding a register.</p>
          ) : null}
          {listReady && stores.length > 0 ? (
            <>
              <Input placeholder="Location" value={name} onChange={(event) => setName(event.target.value)} />
              <Select value={storeId} items={storeItems} onValueChange={(value) => setStoreId(value ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Store" />
                </SelectTrigger>
                <SelectContent>
                  {stores.map((location) => (
                    <SelectItem key={location.id} value={location.id}>
                      {location.name}
                      {stockWarehouseId(locations, location.id) ? "" : " · no inventory"}
                      {registers.some((row) => row.location_id === location.id) ? " · has a register" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                {warehouseId
                  ? `Stock comes from ${placeName(warehouseId)}.`
                  : "This store has no warehouse. Add its back room or link a standalone warehouse before it can sell."}
              </p>
              <Button type="button" className="w-fit" disabled={saving || !name.trim() || !storeId || !warehouseId || storeHasRegister} onClick={() => void saveRegister()}>
                {saving ? "Saving…" : "Save register"}
              </Button>
            </>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Tills</CardTitle>
          <CardDescription>{!listReady ? "Loading registers…" : registers.length === 0 ? "No registers yet." : `${registers.length} register${registers.length === 1 ? "" : "s"}.`}</CardDescription>
        </CardHeader>
        {!listReady ? <CardContent><FormSkeleton sections={2} /></CardContent> : null}
        {listReady && registers.length > 0 ? (
          <CardContent className="flex flex-col gap-3 text-sm">
            {registers.map((row) => (
              <div key={row.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{registerTitle(row, locations)}</p>
                  <p className="text-muted-foreground">
                    {placeName(row.location_id)} · stock from {placeName(row.warehouse_id)}
                  </p>
                </div>
                <StatusBadge status={row.status} />
              </div>
            ))}
          </CardContent>
        ) : null}
      </Card>
    </div>
  )
}
