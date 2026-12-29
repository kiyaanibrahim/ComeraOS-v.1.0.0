"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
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
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/sonner"
import { pushIslandConfirm } from "@/lib/island-toast"
import { slugFromName } from "@/lib/businesses"
import { isNameTaken, uniqueBusinessMessage } from "@/lib/unique-name"
import { readCompanyLocale } from "@/lib/business-locale"
import { isRetailIndustry } from "@/lib/industries"
import { asRetailCategory, categoryForWrite, retailCategoryOptions } from "@/lib/retail-category"
import { createClient } from "@/lib/supabase/client"
import { finishBusinessStorageWipe, removeBusinessStorage } from "@/lib/storage"
import { ensureSetupInventory } from "@/components/setup/setup-writes"
import {
  type Employee,
  type SalesChannel,
  type SetupAction,
  type SetupData,
  sells,
} from "@/components/setup/model"

async function publishAddress(
  supabase: ReturnType<typeof createClient>,
  businessId: string,
  line: string,
) {
  const trimmed = line.trim()
  if (!businessId || !trimmed) return
  const current = await supabase.from("business_settings").select("address").eq("business_id", businessId).maybeSingle()
  if (current.error || !current.data) return
  const address = current.data.address
  const existing = address && typeof address === "object" && !Array.isArray(address) && typeof address.line === "string" ? address.line.trim() : ""
  if (existing) return
  await supabase.from("business_settings").update({ address: { line: trimmed } }).eq("business_id", businessId)
}

const channels = {
  physical: "Physical store",
  online: "Online store",
  both: "Physical / online store",
} as const

function descendants(employees: Employee[], id: string) {
  const blocked = new Set<string>([id])
  const walk = (current: string) => {
    for (const employee of employees) {
      if (employee.reportsToId === current && !blocked.has(employee.id)) {
        blocked.add(employee.id)
        walk(employee.id)
      }
    }
  }
  walk(id)
  return blocked
}

export function SetupDialog({
  action,
  data,
  onClose,
  onSaved,
  onReload,
}: {
  action: SetupAction
  data: SetupData
  onClose: () => void
  onSaved: () => Promise<void>
  onReload: () => Promise<void>
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogBody key={JSON.stringify(action)} action={action} data={data} onClose={onClose} onSaved={onSaved} onReload={onReload} />
      </DialogContent>
    </Dialog>
  )
}

function DialogBody({
  action,
  data,
  onClose,
  onSaved,
  onReload,
}: {
  action: SetupAction
  data: SetupData
  onClose: () => void
  onSaved: () => Promise<void>
  onReload: () => Promise<void>
}) {
  const supabase = createClient()
  const [saving, setSaving] = useState(false)
  const [addingStaff, setAddingStaff] = useState<string | null>(null)

  async function finish(error: { message: string } | null, success: string) {
    setSaving(false)
    if (error) {
      toast.error(uniqueBusinessMessage(error))
      return
    }
    toast.success(success)
    await onSaved()
  }

  if (action.type === "industry") {
    const industry = data.industries.find((row) => row.id === action.id)
    const usedBy = data.businesses.filter((row) => row.industryId === action.id)
    return (
      <>
        <DialogHeader>
          <DialogTitle>Industry</DialogTitle>
          <DialogDescription>Businesses under this industry use it as their kind of trade.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="setup-industry-name">Industry</FieldLabel>
          <Input id="setup-industry-name" value={industry?.name ?? ""} readOnly />
        </Field>
        {industry && data.electronics.some((row) => row.industryId === industry.id) ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">Electronics uses IMEI tracking. Assign IMEIs on each shipment in Procurement before the phones enter inventory.</p>
            {data.electronics
              .filter((row) => row.industryId === industry.id)
              .map((row) => (
                <div key={row.businessId} className="grid gap-1 rounded-lg border px-3 py-2 text-sm">
                  <div className="font-medium">{row.name}</div>
                  <div className="flex flex-wrap gap-3">
                    <Link className="underline-offset-4 hover:underline" href={`/app/${row.slug}/products`}>Products</Link>
                    <Link className="underline-offset-4 hover:underline" href={`/app/${row.slug}/inventory`}>Inventory</Link>
                    <Link className="underline-offset-4 hover:underline" href={`/app/${row.slug}/procurement`}>Procurement</Link>
                  </div>
                </div>
              ))}
          </div>
        ) : null}
        <DialogFooter>
          {data.isOwner && industry ? (
            <Button
              type="button"
              variant="destructive"
              className="sm:mr-auto"
              disabled={saving}
              onClick={() => {
                const title = industry.name
                if (usedBy.length > 0) {
                  toast.error(`Delete the businesses under ${title} first.`)
                  return
                }
                pushIslandConfirm(`Delete ${title}?`, () => {
                  pushIslandConfirm(
                    `${title} will be deleted for good.`,
                    () => {
                      setSaving(true)
                      void supabase
                        .from("company_industries")
                        .delete()
                        .eq("id", industry.id)
                        .then((result) => finish(result.error, "Industry deleted."))
                    },
                    { label: "Delete forever", destructive: true },
                  )
                }, { label: "Continue" })
              }}
            >
              Delete
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </>
    )
  }

  if (action.type === "add-business" || action.type === "business") {
    const current = action.type === "business" ? data.businesses.find((row) => row.id === action.id) : null
    const industryId = action.type === "add-business" ? action.industryId : current?.industryId ?? ""
    const industryName = data.industries.find((row) => row.id === industryId)?.name ?? "Retail"
    return (
      <BusinessForm
        initialName={current?.name ?? ""}
        initialIndustry={industryId ?? ""}
        initialIndustryName={industryName}
        initialCategory={current?.retailCategory ?? "retail"}
        saving={saving}
        onClose={onClose}
        onDelete={current ? async () => {
          const title = current.name
          pushIslandConfirm(`Delete ${title}?`, () => {
            pushIslandConfirm(
              `${title} and its records will be deleted for good.`,
              () => {
                setSaving(true)
                void (async () => {
                  try {
                    await removeBusinessStorage(supabase, current.id)
                  } catch (storageError) {
                    finish(storageError instanceof Error ? storageError : { message: "Could not remove business files." }, "Business deleted.")
                    return
                  }
                  const result = await supabase.rpc("delete_business", { p_business_id: current.id })
                  if (result.error) {
                    finish(result.error, "Business deleted.")
                    return
                  }
                  try {
                    await finishBusinessStorageWipe(supabase, current.id)
                  } catch (storageError) {
                    finish(storageError instanceof Error ? storageError : { message: "Business deleted, but leftover files could not be removed." }, "Business deleted.")
                    return
                  }
                  finish(null, "Business deleted.")
                })()
              },
              { label: "Delete forever", destructive: true },
            )
          }, { label: "Continue" })
        } : undefined}
        onSave={async (name, nextIndustry, retailCategory) => {
          setSaving(true)
          if (!current) {
            const { data: auth } = await supabase.auth.getUser()
            const user = auth.user
            if (!user) {
              await finish({ message: "Sign in before making changes." }, "")
              return
            }
            let error: { message: string } | null = { message: "That business name already exists." }
            const base = slugFromName(name)
            for (let attempt = 0; attempt < 6; attempt += 1) {
              const slug = attempt === 0 ? base : `${base}-${attempt + 1}`
              const siblings = data.businesses.filter((business) => business.industryId === nextIndustry)
              const positions = siblings.map((business) => business.mapPosition)
              const side = action.type === "add-business" ? action.side : "right"
              const mapPosition = positions.length === 0 ? 0 : side === "left" ? Math.min(...positions) - 1 : Math.max(...positions) + 1
              const locale = readCompanyLocale(data.company.id)
              const industry = data.industries.find((row) => row.id === nextIndustry)
              const result = await supabase.from("businesses").insert({
                name,
                slug,
                owner_id: user.id,
                company_id: data.company.id,
                industry_id: nextIndustry,
                retail_category: categoryForWrite(retailCategory, industry?.name),
                map_position: mapPosition,
                timezone: locale.timezone,
                currency: locale.currency,
              })
              if (!result.error) {
                error = null
                break
              }
              error = { message: uniqueBusinessMessage(result.error) }
              if (result.error.code !== "23505" || isNameTaken(result.error)) break
            }
            await finish(error, "Business added.")
            return
          }
          const result = await supabase
            .from("businesses")
            .update({
              name,
              industry_id: nextIndustry,
              retail_category: categoryForWrite(
                retailCategory,
                data.industries.find((row) => row.id === nextIndustry)?.name,
              ),
            })
            .eq("id", current.id)
          await finish(result.error, "Business saved.")
        }}
      />
    )
  }

  if (action.type === "add-place" || action.type === "place") {
    const current = action.type === "place" ? data.places.find((row) => row.id === action.id) : null
    const businessId = action.type === "add-place" ? action.businessId : current?.businessId ?? ""
    return (
      <PlaceForm
        initialName={current?.name ?? ""}
        initialLine={current?.line ?? ""}
        saving={saving}
        onClose={onClose}
        onSave={async (name, line) => {
          setSaving(true)
          const address = { line }
          const result = current
            ? await supabase.from("places").update({ name, address }).eq("id", current.id)
            : await supabase.from("places").insert({ business_id: businessId, name, address })
          if (!result.error) await publishAddress(supabase, businessId, line)
          await finish(result.error, current ? "Location saved." : "Location added.")
        }}
      />
    )
  }

  if (action.type === "add-store" || (action.type === "location" && sells(data.locations.find((row) => row.id === action.id)?.kind ?? "store"))) {
    const current = action.type === "location" ? data.locations.find((row) => row.id === action.id) ?? null : null
    const businessId = action.type === "add-store" ? action.businessId : current?.businessId ?? ""
    const placeId = action.type === "add-store" ? action.placeId : current?.placeId ?? null
    return (
      <StoreForm
        initial={current}
        saving={saving}
        onClose={onClose}
        onSave={async (draft) => {
          setSaving(true)
          const placeLine = data.places.find((place) => place.id === placeId)?.line ?? ""
          const line = draft.line.trim() || placeLine.trim()
          const payload = {
            name: draft.name,
            kind: current?.kind === "site" ? "site" : "store",
            address: { line },
            is_active: draft.active,
            place_id: placeId,
            sales_channel: draft.channel,
          }
          if (current) {
            const result = await supabase.from("locations").update(payload).eq("id", current.id)
            if (!result.error) {
              await publishAddress(supabase, businessId, line)
              const warehouse = data.locations.find((row) => row.kind === "warehouse" && row.parentStoreId === current.id)
              if (warehouse) {
                await supabase.from("locations").update({ address: { line } }).eq("id", warehouse.id)
              } else {
                const inventory = await ensureSetupInventory(supabase, {
                  id: current.id,
                  businessId,
                  placeId,
                  line,
                  isActive: draft.active,
                })
                if (inventory.error) {
                  await finish(inventory.error, "")
                  return
                }
              }
            }
            await finish(result.error, "Store saved.")
            return
          }
          const created = await supabase.from("locations").insert({ ...payload, business_id: businessId }).select("id").single()
          if (!created.error && created.data) {
            await publishAddress(supabase, businessId, line)
            const inventory = await ensureSetupInventory(supabase, {
              id: created.data.id,
              businessId,
              placeId,
              line,
              isActive: draft.active,
            })
            if (inventory.error) {
              await finish(inventory.error, "")
              return
            }
          }
          await finish(created.error, "Store added.")
        }}
      />
    )
  }

  if (action.type === "add-warehouse" || action.type === "location") {
    const current = action.type === "location" ? data.locations.find((row) => row.id === action.id) ?? null : null
    const businessId = action.type === "add-warehouse" ? action.businessId : current?.businessId ?? ""
    const placeId = action.type === "add-warehouse" ? action.placeId : current?.placeId ?? null
    const storeId = action.type === "add-warehouse" ? action.storeId : current?.parentStoreId ?? null
    const store = storeId ? data.locations.find((row) => row.id === storeId) ?? null : null
    const followsStore = Boolean(store && sells(store.kind) && store.isActive)
    return (
      <WarehouseForm
        initialName={current?.name ?? (store ? "Inventory" : "")}
        initialLine={current?.line || store?.line || ""}
        initialActive={followsStore || (current?.isActive ?? true)}
        followsStore={followsStore}
        linked={Boolean(store)}
        saving={saving}
        onClose={onClose}
        onSave={async (name, line, active) => {
          setSaving(true)
          const placeLine = data.places.find((place) => place.id === placeId)?.line ?? ""
          const savedLine = store ? store.line.trim() : line.trim() || placeLine.trim()
          const savedName = store ? "Inventory" : name
          if (current) {
            const result = await supabase
              .from("locations")
              .update({ name: savedName, address: { line: savedLine }, is_active: followsStore || active, place_id: placeId })
              .eq("id", current.id)
            if (!result.error) await publishAddress(supabase, businessId, savedLine)
            await finish(result.error, store ? "Inventory saved." : "Warehouse saved.")
            return
          }
          const created = await supabase
            .from("locations")
            .insert({
              business_id: businessId,
              place_id: store?.placeId ?? placeId,
              name: savedName,
              kind: "warehouse",
              address: { line: savedLine },
              is_active: followsStore || active,
              parent_store_id: storeId,
            })
            .select("id")
            .single()
          if (created.error || !created.data) {
            await finish(created.error ?? { message: storeId ? "Couldn't add the inventory." : "Couldn't add the warehouse." }, "")
            return
          }
          await publishAddress(supabase, businessId, savedLine)
          await finish(null, storeId ? "Inventory added to the store." : "Warehouse added.")
        }}
      />
    )
  }

  if (action.type === "add-register" || action.type === "register") {
    const current = action.type === "register" ? data.registers.find((row) => row.id === action.id) : null
    const store = data.locations.find((row) => row.id === (action.type === "add-register" ? action.storeId : current?.locationId))
    return (
      <NameForm
        title={current ? "Register" : "Add register"}
        description={store?.warehouseId ? "The till sells stock from the store’s inventory, or from a linked warehouse when the store has no inventory of its own." : "Add the store’s inventory or link a warehouse before this till can sell."}
        label="Register name"
        initial={current?.name ?? "Location"}
        saving={saving}
        onClose={onClose}
        onSave={async (name) => {
          if (!store?.warehouseId) {
            toast.error("Add the store’s inventory or link a warehouse first.")
            return
          }
          if (!current && data.registers.some((row) => row.locationId === store.id)) {
            toast.error("This store already has a register.")
            return
          }
          setSaving(true)
          const result = current
            ? await supabase.from("registers").update({ name }).eq("id", current.id)
            : await supabase.from("registers").insert({
                business_id: store.businessId,
                location_id: store.id,
                warehouse_id: store.warehouseId,
                name,
              })
          await finish(result.error, current ? "Register saved." : "Register added.")
        }}
      />
    )
  }

  if (action.type === "link-stock") {
    const store = data.locations.find((row) => row.id === action.storeId) ?? null
    const standalones = data.locations.filter(
      (row) => row.businessId === store?.businessId && row.kind === "warehouse" && !row.parentStoreId,
    )
    return (
      <StockLinkForm
        standalones={standalones}
        initialId={store?.stockWarehouseId ?? ""}
        saving={saving}
        onClose={onClose}
        onSave={async (warehouseId) => {
          if (!store) return
          setSaving(true)
          const result = await supabase
            .from("locations")
            .update({ stock_warehouse_id: warehouseId || null })
            .eq("id", store.id)
          await finish(result.error, warehouseId ? "Warehouse linked." : "Warehouse unlinked.")
        }}
      />
    )
  }

  if (addingStaff) {
    return (
      <EmployeeForm
        data={data}
        current={null}
        initialManager={null}
        initialTitle={addingStaff}
        saving={saving}
        onClose={() => setAddingStaff(null)}
        onSave={async (draft) => {
          setSaving(true)
          const result = await supabase.from("company_employees").insert({
            company_id: data.company.id,
            display_name: draft.name,
            email: draft.email || null,
            phone: draft.phone || null,
            job_title: draft.title || null,
            reports_to_id: draft.reportsToId,
          })
          setSaving(false)
          if (result.error) {
            toast.error(result.error.message)
            return
          }
          toast.success("Staff added.")
          await onReload()
          setAddingStaff(null)
        }}
      />
    )
  }

  if (action.type === "assign-company") {
    return (
      <AssignForm
        data={data}
        assigned={data.companyAssignments.map((row) => row.employeeId)}
        title="Company access"
        description="People here can open every business and every register. You stay on this list as the owner."
        role="Full access"
        locked={[{ id: "owner", name: data.ownerName || "Owner", role: "Owner" }]}
        saving={saving}
        onClose={onClose}
        onAddStaff={data.isOwner ? () => setAddingStaff("Staff") : undefined}
        onAssign={async (employeeId) => {
          setSaving(true)
          const result = await supabase
            .from("employee_company_assignments")
            .insert({ employee_id: employeeId, company_id: data.company.id })
          await finish(result.error, "Company access granted.")
        }}
        onRemove={async (employeeId) => {
          setSaving(true)
          const result = await supabase
            .from("employee_company_assignments")
            .delete()
            .eq("employee_id", employeeId)
            .eq("company_id", data.company.id)
          await finish(result.error, "Company access removed.")
        }}
      />
    )
  }

  if (action.type === "assign-business") {
    const business = data.businesses.find((row) => row.id === action.businessId)
    return (
      <AssignForm
        data={data}
        assigned={data.businessAssignments.filter((row) => row.businessId === action.businessId).map((row) => row.employeeId)}
        title="Business managers"
        description={`${business?.name ?? "This business"} managers can open this business, its locations, and its registers.`}
        role="Manager"
        saving={saving}
        onClose={onClose}
        onAddStaff={data.isOwner ? () => setAddingStaff("Manager") : undefined}
        onAssign={async (employeeId) => {
          setSaving(true)
          const result = await supabase
            .from("employee_business_assignments")
            .insert({ employee_id: employeeId, business_id: action.businessId })
          await finish(result.error, "Manager assigned.")
        }}
        onRemove={async (employeeId) => {
          setSaving(true)
          const result = await supabase
            .from("employee_business_assignments")
            .delete()
            .eq("employee_id", employeeId)
            .eq("business_id", action.businessId)
          await finish(result.error, "Manager removed from the business.")
        }}
      />
    )
  }

  if (action.type === "assign-cashier") {
    const register = data.registers.find((row) => row.id === action.registerId)
    const assigned = data.registerAssignments.filter((row) => row.registerId === action.registerId)
    return (
      <AssignForm
        data={data}
        assigned={assigned.map((row) => row.employeeId)}
        title="Register cashiers"
        description={`Cashiers assigned to ${register?.name ?? "this register"} can use the point of sale on this register only.`}
        role="Cashier"
        saving={saving}
        onClose={onClose}
        onAddStaff={data.isOwner ? () => setAddingStaff("Cashier") : undefined}
        onAssign={async (employeeId) => {
          setSaving(true)
          const result = await supabase
            .from("employee_register_assignments")
            .insert({ employee_id: employeeId, register_id: action.registerId })
          await finish(result.error, "Cashier assigned.")
        }}
        onRemove={async (employeeId) => {
          setSaving(true)
          const result = await supabase
            .from("employee_register_assignments")
            .delete()
            .eq("employee_id", employeeId)
            .eq("register_id", action.registerId)
          await finish(result.error, "Cashier removed from the register.")
        }}
      />
    )
  }

  if (action.type === "assign-staff") {
    const store = data.locations.find((row) => row.id === action.storeId)
    const assigned = data.assignments.filter((row) => row.locationId === action.storeId)
    return (
      <AssignForm
        data={data}
        assigned={assigned.map((row) => row.employeeId)}
        title="Store staff"
        description={`Assign people from the staff directory to ${store?.name ?? "this store"}. This does not change login roles.`}
        role="Staff"
        saving={saving}
        onClose={onClose}
        onAddStaff={data.isOwner ? () => setAddingStaff("Staff") : undefined}
        onAssign={async (employeeId) => {
          setSaving(true)
          const result = await supabase
            .from("employee_store_assignments")
            .insert({ employee_id: employeeId, location_id: action.storeId })
          await finish(result.error, "Staff assigned.")
        }}
        onRemove={async (employeeId) => {
          setSaving(true)
          const result = await supabase
            .from("employee_store_assignments")
            .delete()
            .eq("employee_id", employeeId)
            .eq("location_id", action.storeId)
          await finish(result.error, "Staff removed from the store.")
        }}
      />
    )
  }

  if (action.type === "add-employee" || action.type === "employee") {
    const current = action.type === "employee" ? data.employees.find((row) => row.id === action.id) ?? null : null
    const reportsToId = action.type === "add-employee" ? action.reportsToId : current?.reportsToId ?? null
    const role = action.type === "add-employee" ? action.role : undefined
    return (
      <EmployeeForm
        data={data}
        current={current}
        initialManager={reportsToId}
        initialTitle={role === "cashier" ? "Cashier" : current?.title ?? ""}
        saving={saving}
        onClose={onClose}
        onDelete={current && data.isOwner ? () => {
          const title = current.name
          pushIslandConfirm(`Delete ${title}?`, () => {
            pushIslandConfirm(
              `${title} will be deleted for good.`,
              () => {
                setSaving(true)
                void (async () => {
                  const reports = data.employees.filter((employee) => employee.reportsToId === current.id)
                  if (reports.length > 0) {
                    const moved = await supabase
                      .from("company_employees")
                      .update({ reports_to_id: current.reportsToId })
                      .in("id", reports.map((employee) => employee.id))
                    if (moved.error) {
                      await finish(moved.error, "")
                      return
                    }
                  }
                  const result = await supabase.from("company_employees").delete().eq("id", current.id)
                  await finish(result.error, "Staff deleted.")
                })()
              },
              { label: "Delete forever", destructive: true },
            )
          }, { label: "Continue" })
        } : undefined}
        onSave={async (draft) => {
          setSaving(true)
          const payload = {
            display_name: draft.name,
            email: draft.email || null,
            phone: draft.phone || null,
            job_title: draft.title || null,
            reports_to_id: draft.reportsToId,
          }
          const result = current
            ? await supabase.from("company_employees").update(payload).eq("id", current.id)
            : await supabase.from("company_employees").insert({ ...payload, company_id: data.company.id })
          await finish(result.error, current ? "Staff saved." : "Staff added.")
        }}
      />
    )
  }

  return null
}

function NameForm({
  title,
  description,
  label,
  initial,
  saving,
  onClose,
  onSave,
}: {
  title: string
  description: string
  label: string
  initial: string
  saving: boolean
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initial)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="setup-name">{label}</FieldLabel>
        <Input id="setup-name" value={name} autoFocus onValueChange={setName} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={saving || name.trim() === ""} onClick={() => void onSave(name.trim())}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  )
}

function BusinessForm({
  initialName,
  initialIndustry,
  initialIndustryName,
  initialCategory,
  saving,
  onClose,
  onDelete,
  onSave,
}: {
  initialName: string
  initialIndustry: string
  initialIndustryName: string
  initialCategory: string
  saving: boolean
  onClose: () => void
  onDelete?: () => void
  onSave: (name: string, industryId: string, retailCategory: string) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [retailCategory, setRetailCategory] = useState(asRetailCategory(initialCategory))
  const showCategory = isRetailIndustry(initialIndustryName)
  const categoryItems = retailCategoryOptions.map((option) => ({
    value: option.value,
    label: option.label,
  }))
  return (
    <>
      <DialogHeader>
        <DialogTitle>{initialName ? "Business" : "Add business"}</DialogTitle>
        <DialogDescription>This business operates under the company. Locations and registers use Business settings.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="setup-business">Business name</FieldLabel>
          <Input id="setup-business" value={name} autoFocus onValueChange={setName} />
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-business-industry">Industry</FieldLabel>
          <Input id="setup-business-industry" value={initialIndustryName} readOnly />
        </Field>
        {showCategory ? (
          <Field>
            <FieldLabel htmlFor="setup-business-category">Category</FieldLabel>
            <Select
              value={retailCategory}
              items={categoryItems}
              onValueChange={(value) => setRetailCategory(asRetailCategory(value))}
            >
              <SelectTrigger id="setup-business-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {retailCategoryOptions.map((option) => (
                  <SelectItem key={`category-${option.value}`} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}
      </FieldGroup>
      <DialogFooter>
        {onDelete ? (
          <Button type="button" variant="destructive" className="sm:mr-auto" disabled={saving} onClick={onDelete}>
            Delete
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button
          type="button"
          disabled={saving || name.trim() === "" || !initialIndustry}
          onClick={() => void onSave(name.trim(), initialIndustry, retailCategory)}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  )
}

function PlaceForm({
  initialName,
  initialLine,
  saving,
  onClose,
  onSave,
}: {
  initialName: string
  initialLine: string
  saving: boolean
  onClose: () => void
  onSave: (name: string, line: string) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [line, setLine] = useState(initialLine)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{initialName ? "Location" : "Add location"}</DialogTitle>
        <DialogDescription>A location groups the stores and warehouses at one place.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="setup-place">Location name</FieldLabel>
          <Input id="setup-place" value={name} autoFocus onValueChange={setName} />
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-place-line">Address</FieldLabel>
          <Input id="setup-place-line" value={line} onValueChange={setLine} />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={saving || name.trim() === ""} onClick={() => void onSave(name.trim(), line.trim())}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  )
}

function StoreForm({
  initial,
  saving,
  onClose,
  onSave,
}: {
  initial: SetupData["locations"][number] | null
  saving: boolean
  onClose: () => void
  onSave: (draft: { name: string; line: string; channel: SalesChannel; active: boolean }) => Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? "")
  const [line, setLine] = useState(initial?.line ?? "")
  const [channel, setChannel] = useState<SalesChannel>(initial?.channel ?? "physical")
  const [active, setActive] = useState(initial?.isActive ?? true)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{initial ? "Store" : "Add store"}</DialogTitle>
        <DialogDescription>A store sits under the business. Add its inventory, register, and staff from the store card.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="setup-store">Store name</FieldLabel>
          <Input id="setup-store" value={name} autoFocus onValueChange={setName} />
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-store-line">Address</FieldLabel>
          <Input id="setup-store-line" value={line} onValueChange={setLine} />
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-channel">Store</FieldLabel>
          <Select value={channel} items={channels} onValueChange={(value) => setChannel(value === "online" || value === "both" ? value : "physical")}>
            <SelectTrigger id="setup-channel" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(channels).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field orientation="horizontal">
          <Switch id="setup-store-active" checked={active} onCheckedChange={setActive} />
          <FieldLabel htmlFor="setup-store-active">Active</FieldLabel>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button
          type="button"
          disabled={saving || name.trim() === ""}
          onClick={() => void onSave({ name: name.trim(), line: line.trim(), channel, active })}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  )
}

function StockLinkForm({
  standalones,
  initialId,
  saving,
  onClose,
  onSave,
}: {
  standalones: SetupData["locations"]
  initialId: string
  saving: boolean
  onClose: () => void
  onSave: (warehouseId: string) => Promise<void>
}) {
  const [warehouseId, setWarehouseId] = useState(initialId)
  const items = Object.fromEntries(standalones.map((row) => [row.id, row.name]))
  return (
    <>
      <DialogHeader>
        <DialogTitle>Link warehouse</DialogTitle>
        <DialogDescription>Stock comes from the store’s inventory first. This link is the fallback, drawn as a dashed line.</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="setup-stock-warehouse">Warehouse</FieldLabel>
        <Select value={warehouseId} items={items} onValueChange={(value) => setWarehouseId(value ?? "")}>
          <SelectTrigger id="setup-stock-warehouse" className="w-full">
            <SelectValue placeholder="Choose a warehouse" />
          </SelectTrigger>
          <SelectContent>
            {standalones.map((row) => (
              <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        {initialId ? (
          <Button type="button" variant="outline" disabled={saving} onClick={() => void onSave("")}>Unlink</Button>
        ) : null}
        <Button type="button" disabled={saving || warehouseId === ""} onClick={() => void onSave(warehouseId)}>
          {saving ? "Saving…" : "Link"}
        </Button>
      </DialogFooter>
    </>
  )
}

function WarehouseForm({
  initialName,
  initialLine,
  initialActive,
  followsStore,
  linked,
  saving,
  onClose,
  onSave,
}: {
  initialName: string
  initialLine: string
  initialActive: boolean
  followsStore: boolean
  linked: boolean
  saving: boolean
  onClose: () => void
  onSave: (name: string, line: string, active: boolean) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [line, setLine] = useState(initialLine)
  const [active, setActive] = useState(initialActive)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{linked ? (initialName ? "Inventory" : "Add inventory") : initialName ? "Warehouse" : "Add warehouse"}</DialogTitle>
        <DialogDescription>
          {linked ? "This is the store’s inventory, in the same place and at the same address." : "A warehouse is its own location. Stores can link it as a stock source."}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        {linked ? null : (
          <>
            <Field>
              <FieldLabel htmlFor="setup-warehouse">Warehouse name</FieldLabel>
              <Input id="setup-warehouse" value={name} autoFocus onValueChange={setName} />
            </Field>
            <Field>
              <FieldLabel htmlFor="setup-warehouse-line">Address</FieldLabel>
              <Input id="setup-warehouse-line" value={line} onValueChange={setLine} />
            </Field>
          </>
        )}
        {followsStore ? null : (
          <Field orientation="horizontal">
            <Switch id="setup-warehouse-active" checked={active} onCheckedChange={setActive} />
            <FieldLabel htmlFor="setup-warehouse-active">Active</FieldLabel>
          </Field>
        )}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={saving || (!linked && name.trim() === "")} onClick={() => void onSave(linked ? "Inventory" : name.trim(), line.trim(), active)}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  )
}

function AssignForm({
  data,
  assigned,
  title,
  description,
  role,
  locked = [],
  saving,
  onClose,
  onAddStaff,
  onAssign,
  onRemove,
}: {
  data: SetupData
  assigned: string[]
  title: string
  description: string
  role: string
  locked?: { id: string; name: string; role?: string }[]
  saving: boolean
  onClose: () => void
  onAddStaff?: () => void
  onAssign: (employeeId: string) => Promise<void>
  onRemove: (employeeId: string) => Promise<void>
}) {
  const available = data.employees.filter((employee) => !assigned.includes(employee.id))
  const [employeeId, setEmployeeId] = useState(available[0]?.id ?? "")
  const [pendingId, setPendingId] = useState<string | null>(null)
  const items = Object.fromEntries(available.map((employee) => [employee.id, employee.title ? `${employee.name} · ${employee.title}` : employee.name]))
  const listed = assigned.length > 0 || locked.length > 0
  const availableKey = available.map((employee) => employee.id).join(",")
  useEffect(() => {
    if (employeeId && available.some((employee) => employee.id === employeeId)) return
    setEmployeeId(available[0]?.id ?? "")
  }, [available, availableKey, employeeId])
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Job title</TableHead>
            <TableHead className="w-24 text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {listed ? (
            <>
              {locked.map((person) => (
                <TableRow key={person.id}>
                  <TableCell className="font-medium">{person.name}</TableCell>
                  <TableCell className="text-muted-foreground">{person.role ?? role}</TableCell>
                  <TableCell />
                </TableRow>
              ))}
              {assigned.map((id) => {
                const employee = data.employees.find((row) => row.id === id)
                return (
                  <TableRow key={id}>
                    <TableCell className="font-medium">{employee?.name ?? "Staff"}</TableCell>
                    <TableCell className="text-muted-foreground">{employee?.title || "—"}</TableCell>
                    <TableCell className="text-right">
                      <span className="inline-flex justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setPendingId((current) => current === id ? null : id)}>
                          Remove
                        </Button>
                        {pendingId === id ? (
                          <Button type="button" size="sm" disabled={saving} onClick={() => void onRemove(id)}>
                            Confirm
                          </Button>
                        ) : null}
                      </span>
                    </TableCell>
                  </TableRow>
                )
              })}
            </>
          ) : (
            <TableRow>
              <TableCell colSpan={3} className="text-muted-foreground">Nobody is assigned yet.</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {available.length > 0 ? (
        <Field>
          <FieldLabel htmlFor="setup-assign">Staff directory</FieldLabel>
          <Select value={employeeId} items={items} onValueChange={(value) => setEmployeeId(value ?? "")}>
            <SelectTrigger id="setup-assign" className="w-full">
              <SelectValue placeholder="Choose a person" />
            </SelectTrigger>
            <SelectContent>
              {available.map((employee) => (
                <SelectItem key={employee.id} value={employee.id}>
                  <span>{employee.name}</span>
                  {employee.title ? <span className="text-muted-foreground">{employee.title}</span> : null}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : (
        <p className="text-sm text-muted-foreground">
          {data.employees.length === 0
            ? onAddStaff
              ? "The staff directory is empty. Add someone, then assign them."
              : "The staff directory is empty."
            : "Everyone in the staff directory is already assigned."}
        </p>
      )}
      <DialogFooter>
        {onAddStaff ? (
          <Button type="button" variant="outline" className="sm:mr-auto" disabled={saving} onClick={onAddStaff}>
            Add staff
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={onClose}>Close</Button>
        <Button type="button" disabled={saving || employeeId === ""} onClick={() => void onAssign(employeeId)}>
          {saving ? "Saving…" : "Assign"}
        </Button>
      </DialogFooter>
    </>
  )
}

const presetTitles = ["Staff", "Cashier", "Manager"]

function collectTitles(employees: Employee[], extra: string[], current: string) {
  const titles: string[] = []
  const seen = new Set<string>()
  for (const title of [...presetTitles, ...extra, ...employees.map((employee) => employee.title), current]) {
    const trimmed = title.trim()
    const key = trimmed.toLowerCase()
    if (!trimmed || seen.has(key)) continue
    seen.add(key)
    titles.push(trimmed)
  }
  return titles
}

function EmployeeForm({
  data,
  current,
  initialManager,
  initialTitle,
  saving,
  onClose,
  onDelete,
  onSave,
}: {
  data: SetupData
  current: Employee | null
  initialManager: string | null
  initialTitle: string
  saving: boolean
  onClose: () => void
  onDelete?: () => void
  onSave: (draft: { name: string; email: string; phone: string; title: string; reportsToId: string | null }) => Promise<void>
}) {
  const [name, setName] = useState(current?.name ?? "")
  const [email, setEmail] = useState(current?.email ?? "")
  const [phone, setPhone] = useState(current?.phone ?? "")
  const [title, setTitle] = useState(initialTitle || "Staff")
  const [created, setCreated] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [draftTitle, setDraftTitle] = useState("")
  const [manager, setManager] = useState(initialManager ?? "owner")
  const titles = collectTitles(data.employees, created, title)
  function addTitle() {
    const next = draftTitle.trim().replace(/\s+/g, " ")
    if (!next) return
    const existing = titles.find((item) => item.toLowerCase() === next.toLowerCase())
    if (!existing) setCreated((currentTitles) => [...currentTitles, next])
    setTitle(existing ?? next)
    setDraftTitle("")
    setCreating(false)
  }
  const blocked = current ? descendants(data.employees, current.id) : new Set<string>()
  const managers = data.employees.filter((employee) => !blocked.has(employee.id))
  const items = { owner: data.ownerName || "Owner", ...Object.fromEntries(managers.map((employee) => [employee.id, employee.name])) }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{current ? "Staff" : initialTitle === "Cashier" ? "Add cashier" : "Add staff"}</DialogTitle>
        <DialogDescription>Directory details and who they report to. Staff logins stay in Business settings.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="setup-employee">Name</FieldLabel>
          <Input id="setup-employee" value={name} autoFocus onValueChange={setName} />
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-employee-title">Job title</FieldLabel>
          {creating ? (
            <div className="flex gap-2">
              <Input
                id="setup-employee-title"
                value={draftTitle}
                autoFocus
                placeholder="Job title"
                onValueChange={setDraftTitle}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return
                  event.preventDefault()
                  addTitle()
                }}
              />
              <Button type="button" variant="outline" onClick={() => { setDraftTitle(""); setCreating(false) }}>
                Cancel
              </Button>
              <Button type="button" disabled={draftTitle.trim() === ""} onClick={addTitle}>
                Add
              </Button>
            </div>
          ) : (
            <Select
              value={title}
              items={{ ...Object.fromEntries(titles.map((item) => [item, item])), __create__: "Create job title" }}
              onValueChange={(value) => {
                if (value === "__create__") {
                  setCreating(true)
                  return
                }
                setTitle(value ?? "Staff")
              }}
            >
              <SelectTrigger id="setup-employee-title" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {titles.map((item) => (
                  <SelectItem key={item} value={item}>{item}</SelectItem>
                ))}
                <SelectSeparator />
                <SelectItem value="__create__">Create job title</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-employee-email">Email</FieldLabel>
          <Input id="setup-employee-email" value={email} onValueChange={setEmail} />
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-employee-phone">Phone</FieldLabel>
          <Input id="setup-employee-phone" value={phone} onValueChange={setPhone} />
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-employee-manager">Reports to</FieldLabel>
          <Select value={manager} items={items} onValueChange={(value) => setManager(value ?? "owner")}>
            <SelectTrigger id="setup-employee-manager" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="owner">{data.ownerName || "Owner"}</SelectItem>
              {managers.map((employee) => (
                <SelectItem key={employee.id} value={employee.id}>{employee.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </FieldGroup>
      <DialogFooter>
        {onDelete ? (
          <Button type="button" variant="destructive" className="sm:mr-auto" disabled={saving} onClick={onDelete}>
            Delete
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button
          type="button"
          disabled={saving || name.trim() === ""}
          onClick={() => void onSave({
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim(),
            title: title.trim(),
            reportsToId: manager === "owner" ? null : manager,
          })}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  )
}
