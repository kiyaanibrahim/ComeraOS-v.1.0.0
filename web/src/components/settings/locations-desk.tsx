"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { ConfirmDialog } from "@/components/data-table/confirm-dialog"
import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { DataTableRowActions } from "@/components/data-table/data-table-row-actions"
import { Button } from "@/components/ui/button"
import { useListReady } from "@/components/ui/skeleton"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { useBusiness } from "@/lib/flow/use-business"
import type { Json } from "@/lib/supabase/database.types"

const kinds = {
  store: "Store",
  warehouse: "Warehouse",
  site: "Site",
} as const

type Kind = keyof typeof kinds

type LocationRow = {
  id: string
  name: string
  kind: Kind
  line: string
  is_active: boolean
  fulfillment_warehouse_id: string | null
  parent_store_id: string | null
  stock_warehouse_id: string | null
  warehouse: string
  register: string
  attachedWarehouseId: string | null
  registerId: string | null
  sales_channel: string | null
}

const channels = {
  physical: "Physical",
  online: "Online",
  both: "Physical / Online",
} as const

function addressLine(address: Json): string {
  if (!address || typeof address !== "object" || Array.isArray(address)) return ""
  const line = address.line
  return typeof line === "string" ? line : ""
}

function asKind(value: string): Kind {
  if (value === "warehouse" || value === "site") return value
  return "store"
}

function warehouseLabel(
  row: { id: string; kind: string; stock_warehouse_id: string | null },
  rows: { id: string; name: string; kind: string; parent_store_id: string | null; is_active: boolean }[],
) {
  if (asKind(row.kind) === "warehouse") return "External"
  const attached = rows.find((item) => asKind(item.kind) === "warehouse" && item.parent_store_id === row.id)
  if (attached) return "Warehouse"
  if (!row.stock_warehouse_id) return "—"
  return rows.find((item) => item.id === row.stock_warehouse_id)?.name ?? "Warehouse"
}

function locationCount(rows: LocationRow[]) {
  if (rows.length === 0) return "No locations yet."
  const stores = rows.filter((row) => row.kind !== "warehouse").length
  const standalone = rows.length - stores
  const parts: string[] = []
  if (stores > 0) parts.push(`${stores} store${stores === 1 ? "" : "s"}`)
  if (standalone > 0) parts.push(`${standalone} external warehouse${standalone === 1 ? "" : "s"}`)
  return parts.join(", ")
}

type SetupStep = "kind" | "channel" | "address" | "warehouse" | "register"

const emptyDraft = {
  id: null as string | null,
  name: "",
  kind: "store" as Kind,
  line: "",
  isActive: true,
  fulfillmentWarehouseId: "",
  channel: "" as "" | keyof typeof channels,
  addRegister: false,
}

export function LocationsDesk({ businessKey }: { businessKey: string }) {
  const { supabase, business, ready, error: loadError } = useBusiness(businessKey)
  const { ready: listReady, markReady } = useListReady(business?.id)
  const canManage = useCanManage(supabase, business?.id ?? null)
  const [rows, setRows] = useState<LocationRow[]>([])
  const [attachedWarehouses, setAttachedWarehouses] = useState<{ id: string; parent_store_id: string; is_active: boolean }[]>([])
  const [registers, setRegisters] = useState<{ id: string; location_id: string }[]>([])
  const [draft, setDraft] = useState(emptyDraft)
  const [step, setStep] = useState<SetupStep>("kind")
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<LocationRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [businessAddress, setBusinessAddress] = useState("")
  const [savingAddress, setSavingAddress] = useState(false)

  const reload = useCallback(async () => {
    if (!business) return
    const [locationResult, registerResult, settingsResult] = await Promise.all([
      supabase
        .from("locations")
        .select("id, name, kind, address, is_active, fulfillment_warehouse_id, parent_store_id, stock_warehouse_id, place_id, sales_channel")
        .eq("business_id", business.id)
        .order("name"),
      supabase.from("registers").select("id, location_id").eq("business_id", business.id),
      supabase.from("business_settings").select("address").eq("business_id", business.id).maybeSingle(),
    ])
    if (locationResult.error || registerResult.error || settingsResult.error) {
      toast.error(locationResult.error?.message ?? registerResult.error?.message ?? settingsResult.error?.message ?? "Couldn't load locations.")
      return
    }
    setBusinessAddress(addressLine(settingsResult.data?.address ?? null))
    const data = locationResult.data ?? []
    const registerRows = registerResult.data ?? []
    setRegisters(registerRows)
    setAttachedWarehouses(
      data
        .filter((row) => asKind(row.kind) === "warehouse" && row.parent_store_id)
        .map((row) => ({ id: row.id, parent_store_id: row.parent_store_id as string, is_active: row.is_active })),
    )
    const visible = data.filter((row) => !(asKind(row.kind) === "warehouse" && row.parent_store_id))
    setRows(
      visible.map((row) => {
        const attached = data.find((item) => asKind(item.kind) === "warehouse" && item.parent_store_id === row.id)
        const register = registerRows.find((item) => item.location_id === row.id)
        const selling = asKind(row.kind) !== "warehouse"
        const hidden = selling && !row.is_active
        return {
        id: row.id,
        name: row.name,
        kind: asKind(row.kind),
        line: addressLine(row.address),
        is_active: row.is_active,
        fulfillment_warehouse_id: row.fulfillment_warehouse_id,
        parent_store_id: row.parent_store_id,
        stock_warehouse_id: row.stock_warehouse_id,
        warehouse: hidden ? "—" : warehouseLabel(row, data),
        register: !selling || hidden ? "—" : register ? "Register" : "—",
        attachedWarehouseId: attached?.id ?? null,
        registerId: register?.id ?? null,
        sales_channel: row.sales_channel,
        }
      }),
    )
  }, [business, supabase])

  useEffect(() => {
    if (!business) return
    let stop = false
    void reload().finally(() => {
      if (!stop) markReady()
    })
    return () => {
      stop = true
    }
  }, [business, reload, markReady])

  const warehouses = rows.filter((row) => row.kind === "warehouse")
  const warehouseItems = Object.fromEntries(warehouses.map((row) => [row.id, row.name]))
  const sells = draft.kind === "store" || draft.kind === "site"
  const editing = draft.id !== null

  function openCreate() {
    setDraft(emptyDraft)
    setStep("kind")
    setOpen(true)
  }

  function openEdit(row: LocationRow) {
    setDraft({
      id: row.id,
      name: row.name,
      kind: row.kind,
      line: row.line,
      isActive: row.is_active,
      fulfillmentWarehouseId: row.stock_warehouse_id ?? "",
      channel: row.sales_channel === "online" || row.sales_channel === "both" || row.sales_channel === "physical" ? row.sales_channel : "",
      addRegister: false,
    })
    setStep("address")
    setOpen(true)
  }

  function chooseKind(kind: "store" | "warehouse") {
    setDraft((current) => ({ ...current, kind, addRegister: false }))
    setStep("channel")
  }

  function chooseChannel(channel: keyof typeof channels) {
    setDraft((current) => ({ ...current, channel }))
    setStep("address")
  }

  function continueFromAddress() {
    const name = draft.name.trim()
    if (!name) {
      toast.error("Enter a name for the location.")
      return
    }
    if (!sells) {
      void save(false)
      return
    }
    setStep("warehouse")
  }

  async function save(addRegister: boolean) {
    if (!business) return
    const name = draft.name.trim()
    if (!name) {
      toast.error("Enter a name for the location.")
      return
    }
    setSaving(true)
    const channel = draft.channel === "physical" || draft.channel === "online" || draft.channel === "both" ? draft.channel : null
    const line = draft.line.trim()
    const payload = {
      name,
      kind: draft.kind === "site" ? "site" : sells ? "store" : "warehouse",
      address: { line },
      is_active: draft.isActive,
      parent_store_id: null,
      stock_warehouse_id: sells ? draft.fulfillmentWarehouseId || null : null,
      sales_channel: channel,
    }
    const result = draft.id
      ? await supabase.from("locations").update(payload).eq("id", draft.id).eq("business_id", business.id).select("id").single()
      : await supabase.from("locations").insert({ ...payload, business_id: business.id }).select("id").single()
    if (result.error || !result.data) {
      setSaving(false)
      toast.error(result.error?.message ?? "Couldn't save the location.")
      return
    }
    if (sells) {
      const warehouse = await ensureWarehouse(result.data.id, line)
      if (warehouse.error || !warehouse.id) {
        setSaving(false)
        toast.error(warehouse.error ?? "Couldn't assign the warehouse.")
        await reload()
        return
      }
      if (addRegister) {
        const registerError = await ensureRegister(result.data.id, warehouse.id, true)
        if (registerError) {
          setSaving(false)
          toast.error(registerError)
          await reload()
          return
        }
      }
    }
    setSaving(false)
    toast.success(draft.id ? "Location saved." : "Location added.")
    setOpen(false)
    setDraft(emptyDraft)
    setStep("kind")
    await reload()
  }

  async function ensureWarehouse(storeId: string, line: string) {
    const existing = attachedWarehouses.find((item) => item.parent_store_id === storeId)
    if (existing) {
      const result = await supabase.from("locations").update({ address: { line }, is_active: draft.isActive }).eq("id", existing.id).eq("business_id", business?.id ?? "")
      return { id: existing.id, error: result.error?.message ?? null }
    }
    const created = await supabase
      .from("locations")
      .insert({
        business_id: business?.id ?? "",
        name: "Warehouse",
        kind: "warehouse",
        address: { line },
        is_active: true,
        parent_store_id: storeId,
      })
      .select("id")
      .single()
    return { id: created.data?.id ?? null, error: created.error?.message ?? (created.data ? null : "Couldn't assign the warehouse.") }
  }

  async function ensureRegister(storeId: string, warehouseId: string, create: boolean) {
    const existing = registers.find((item) => item.location_id === storeId)
    if (existing || !create) return null
    const result = await supabase.from("registers").insert({
      business_id: business?.id ?? "",
      name: "Register",
      location_id: storeId,
      warehouse_id: warehouseId,
    })
    return result.error?.message ?? null
  }

  async function saveAddress() {
    if (!business) return
    setSavingAddress(true)
    const { error } = await supabase
      .from("business_settings")
      .update({ address: { line: businessAddress.trim() } })
      .eq("business_id", business.id)
    setSavingAddress(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Address saved.")
  }

  async function remove() {
    if (!business || !pendingDelete) return
    setDeleting(true)
    const { error } = await supabase.from("locations").delete().eq("id", pendingDelete.id).eq("business_id", business.id)
    setDeleting(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Location deleted.")
    setPendingDelete(null)
    await reload()
  }

  const columns = useMemo<ColumnDef<DataTableFeatures, LocationRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
        filterFn: "includesString",
        cell: ({ row }) => row.original.name,
      },
      {
        accessorKey: "warehouse",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Warehouse" />,
      },
      {
        accessorKey: "register",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Register" />,
      },
      {
        accessorKey: "line",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Address" />,
        cell: ({ row }) => row.original.line || "—",
      },
      {
        accessorKey: "sales_channel",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Channel" />,
        cell: ({ row }) => (row.original.sales_channel ? channels[row.original.sales_channel as keyof typeof channels] ?? row.original.sales_channel : "—"),
      },
      {
        accessorKey: "is_active",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Active" />,
        cell: ({ row }) => (
          <span
            className={`inline-block size-2 rounded-full ${row.original.is_active ? "bg-positive" : "bg-destructive"}`}
            title={row.original.is_active ? "Active" : "Inactive"}
            aria-label={row.original.is_active ? "Active" : "Inactive"}
          />
        ),
      },
      {
        id: "actions",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => <DataTableRowActions onEdit={() => openEdit(row.original)} onDelete={() => setPendingDelete(row.original)} />,
      },
    ],
    [attachedWarehouses, registers],
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-xl font-medium tracking-tight">Locations</h1>
          <p className="text-sm text-muted-foreground">
            Stores for {business?.name ?? "this business"}. A store gets its own warehouse, and a register when you set it up. An external warehouse is a separate location a store can connect to.
          </p>
        </div>
        <Button type="button" disabled={!ready || !business} onClick={openCreate}>
          Add location
        </Button>
      </div>
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}
      <Card>
        <CardHeader>
          <CardTitle>Business address</CardTitle>
          <CardDescription>Printed on receipts. Each store still keeps its own address.</CardDescription>
        </CardHeader>
        <CardContent>
          <Field>
            <FieldLabel htmlFor="business-address">Address</FieldLabel>
            <Input id="business-address" value={businessAddress} disabled={!canManage} onValueChange={setBusinessAddress} />
          </Field>
        </CardContent>
        <CardFooter>
          <Button type="button" disabled={!ready || !business || savingAddress || !canManage} onClick={() => void saveAddress()}>
            {savingAddress ? "Saving…" : "Save address"}
          </Button>
        </CardFooter>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Sites</CardTitle>
          <CardDescription>{locationCount(rows)}</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable columns={columns} data={rows} filterColumn="name" filterPlaceholder="Search locations…" empty="Add a store or an external warehouse to start." getRowId={(row) => row.id} loading={!listReady} />
        </CardContent>
      </Card>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editing ? (sells ? "Edit store" : "Edit external warehouse") : step === "kind" ? "Add a location" : step === "channel" ? (sells ? "Store" : "External warehouse") : step === "warehouse" ? "Warehouse" : step === "register" ? "Register" : "Address"}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? sells
                  ? "The warehouse and register stay with this store. An external warehouse is a separate location this store can connect to."
                  : "An external warehouse is its own location. Stores can connect to it."
                : step === "kind"
                  ? "Add a store or an external warehouse."
                  : step === "channel"
                    ? "Choose physical, online, or both."
                    : step === "warehouse"
                      ? "A warehouse is assigned to this store, at the same address."
                      : step === "register"
                        ? "A store needs a register. It sells from the warehouse assigned to the store."
                        : "The address is the place for this location."}
            </DialogDescription>
          </DialogHeader>
          {editing ? (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="location-name">Name</FieldLabel>
                <Input id="location-name" value={draft.name} onValueChange={(value) => setDraft((current) => ({ ...current, name: value }))} />
              </Field>
              <Field>
                <FieldLabel htmlFor="location-channel">Channel</FieldLabel>
                <Select
                  value={draft.channel}
                  items={channels}
                  onValueChange={(value) =>
                    setDraft((current) => ({
                      ...current,
                      channel: value === "online" || value === "both" || value === "physical" ? value : "",
                    }))
                  }
                >
                  <SelectTrigger id="location-channel" className="w-full">
                    <SelectValue placeholder="Physical, online, or both" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(channels).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="location-address">Address</FieldLabel>
                <Input id="location-address" value={draft.line} placeholder="Street, city" onValueChange={(value) => setDraft((current) => ({ ...current, line: value }))} />
              </Field>
              {sells ? (
                <Field>
                  <FieldLabel>Warehouse</FieldLabel>
                  <p className="text-sm text-muted-foreground">
                    {attachedWarehouses.some((item) => item.parent_store_id === draft.id) ? "Warehouse" : "A warehouse will be assigned when you save."}
                  </p>
                </Field>
              ) : null}
              {sells ? (
                <Field>
                  <FieldLabel>Register</FieldLabel>
                  {registers.some((item) => item.location_id === draft.id) || draft.addRegister ? (
                    <p className="text-sm text-muted-foreground">Register</p>
                  ) : (
                    <Button type="button" variant="outline" onClick={() => setDraft((current) => ({ ...current, addRegister: true }))}>
                      Add register
                    </Button>
                  )}
                </Field>
              ) : null}
              {sells && warehouses.length > 0 ? (
                <Field>
                  <FieldLabel htmlFor="location-warehouse">External warehouse</FieldLabel>
                  <Select
                    value={draft.fulfillmentWarehouseId || "none"}
                    items={{ none: "None", ...warehouseItems }}
                    onValueChange={(value) => setDraft((current) => ({ ...current, fulfillmentWarehouseId: !value || value === "none" ? "" : value }))}
                  >
                    <SelectTrigger id="location-warehouse" className="w-full">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {warehouses.map((row) => (
                        <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}
              <Field orientation="horizontal">
                <Switch id="location-active" checked={draft.isActive} onCheckedChange={(checked) => setDraft((current) => ({ ...current, isActive: checked }))} />
                <FieldLabel htmlFor="location-active">Active</FieldLabel>
              </Field>
            </FieldGroup>
          ) : step === "kind" ? (
            <div className="flex flex-col gap-2">
              <Button type="button" variant="outline" onClick={() => chooseKind("store")}>Store</Button>
              <Button type="button" variant="outline" onClick={() => chooseKind("warehouse")}>External warehouse</Button>
            </div>
          ) : step === "channel" ? (
            <div className="flex flex-col gap-2">
              {Object.entries(channels).map(([value, label]) => (
                <Button key={value} type="button" variant="outline" onClick={() => chooseChannel(value as keyof typeof channels)}>{label}</Button>
              ))}
            </div>
          ) : step === "address" ? (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="location-name">Name</FieldLabel>
                <Input id="location-name" value={draft.name} placeholder={sells ? "Store name" : "Warehouse name"} onValueChange={(value) => setDraft((current) => ({ ...current, name: value }))} />
              </Field>
              <Field>
                <FieldLabel htmlFor="location-address">Address</FieldLabel>
                <Input id="location-address" value={draft.line} placeholder="Street, city" onValueChange={(value) => setDraft((current) => ({ ...current, line: value }))} />
              </Field>
            </FieldGroup>
          ) : step === "warehouse" ? (
            <p className="text-sm text-muted-foreground">Warehouse</p>
          ) : (
            <p className="text-sm text-muted-foreground">Register</p>
          )}
          <DialogFooter>
            {step !== "kind" && !editing ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(step === "channel" ? "kind" : step === "address" ? "channel" : step === "warehouse" ? "address" : "warehouse")}
              >
                Back
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            )}
            {editing ? (
              <Button type="button" disabled={!ready || !business || saving} onClick={() => void save(draft.addRegister)}>
                {saving ? "Saving…" : "Save location"}
              </Button>
            ) : step === "address" ? (
              <Button type="button" disabled={!ready || !business || saving} onClick={continueFromAddress}>
                {saving ? "Saving…" : sells ? "Continue" : "Set up warehouse"}
              </Button>
            ) : step === "warehouse" ? (
              <Button type="button" onClick={() => setStep("register")}>Continue</Button>
            ) : step === "register" ? (
              <>
                <Button type="button" variant="outline" disabled={!ready || !business || saving} onClick={() => void save(false)}>
                  Set up without a register
                </Button>
                <Button type="button" disabled={!ready || !business || saving} onClick={() => void save(true)}>
                  {saving ? "Saving…" : "Add register"}
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete location"
        description={pendingDelete ? `Delete ${pendingDelete.name}? Stock, registers, and shipments that use it will block this.` : ""}
        pending={deleting}
        onOpenChange={(next) => {
          if (!next) setPendingDelete(null)
        }}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
