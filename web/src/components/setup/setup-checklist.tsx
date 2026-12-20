"use client"

import { Check, ChevronRight } from "lucide-react"
import { cn } from "cn"

import { isRetailIndustry } from "@/lib/industries"
import { sells, type SetupAction, type SetupData } from "@/components/setup/model"

export type SetupCheckId = "organization" | "industry" | "business" | "store" | "warehouse" | "register"

export type SetupCheckItem = {
  id: SetupCheckId
  label: string
  detail: string
  done: boolean
  ready: boolean
  action: SetupAction | null
}

export function setupChecklist(data: SetupData | null): SetupCheckItem[] {
  const industry = data?.industries.find((row) => isRetailIndustry(row.name)) ?? data?.industries[0] ?? null
  const business = data?.businesses.find((row) => row.industryId === industry?.id) ?? data?.businesses[0] ?? null
  const store = data?.locations.find((row) => sells(row.kind) && (!business || row.businessId === business.id)) ?? null
  const warehouse = store
    ? data?.locations.find((row) => row.id === store.warehouseId) ?? data?.locations.find((row) => row.kind === "warehouse" && row.parentStoreId === store.id) ?? null
    : null
  const register = store ? data?.registers.find((row) => row.locationId === store.id) ?? null : null

  return [
    {
      id: "organization",
      label: "Organization",
      detail: data?.organization.name ?? "Created",
      done: Boolean(data),
      ready: true,
      action: null,
    },
    {
      id: "industry",
      label: "Industry",
      detail: industry?.name ?? "Retail",
      done: Boolean(industry),
      ready: Boolean(data),
      action: industry ? { type: "industry", id: industry.id } : { type: "add-industry" },
    },
    {
      id: "business",
      label: "Business",
      detail: business?.name ?? "Add the business that will sell",
      done: Boolean(business),
      ready: Boolean(industry),
      action: industry
        ? business
          ? { type: "business", id: business.id }
          : { type: "add-business", industryId: industry.id, side: "right" }
        : null,
    },
    {
      id: "store",
      label: "Store",
      detail: store?.name ?? "Add a store",
      done: Boolean(store),
      ready: Boolean(business),
      action: business
        ? store
          ? { type: "location", id: store.id }
          : { type: "add-store", businessId: business.id, placeId: null }
        : null,
    },
    {
      id: "warehouse",
      label: "Warehouse",
      detail: warehouse?.name ?? "Add a warehouse for the store",
      done: Boolean(warehouse),
      ready: Boolean(store),
      action: store
        ? warehouse
          ? { type: "location", id: warehouse.id }
          : { type: "add-warehouse", businessId: store.businessId, placeId: store.placeId, storeId: store.id }
        : null,
    },
    {
      id: "register",
      label: "Register",
      detail: register?.name ?? "Add a register",
      done: Boolean(register),
      ready: Boolean(warehouse),
      action: store
        ? register
          ? { type: "register", id: register.id }
          : { type: "add-register", storeId: store.id }
        : null,
    },
  ]
}

export function setupReadyToSell(items: SetupCheckItem[]) {
  return items.every((item) => item.done)
}

export function SetupChecklist({
  items,
  onSelect,
}: {
  items: SetupCheckItem[]
  onSelect: (action: SetupAction) => void
}) {
  const currentId = items.find((item) => !item.done)?.id ?? null

  return (
    <ol className="flex w-full flex-col gap-2" aria-label="Setup checklist">
      {items.map((item, index) => {
        const current = item.id === currentId
        const clickable = Boolean(item.ready && item.action)
        return (
          <li key={item.id}>
            <button
              type="button"
              disabled={!clickable}
              onClick={() => {
                if (item.action) onSelect(item.action)
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors",
                current
                  ? "cursor-pointer border-foreground/25 bg-muted/70 hover:border-foreground/40 hover:bg-muted active:bg-muted/90"
                  : "border-transparent",
                clickable && !current ? "cursor-pointer hover:bg-muted/40" : null,
                !clickable && "cursor-default",
                !item.ready && "opacity-50"
              )}
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium",
                  item.done && "bg-emerald-500 text-white",
                  current && !item.done && "bg-primary text-primary-foreground ring-4 ring-primary/20",
                  !item.done && !current && "border border-foreground/20 text-muted-foreground"
                )}
              >
                {item.done ? <Check className="size-3.5" aria-hidden /> : index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm font-medium", item.done && "text-emerald-400")}>{item.label}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">{item.detail}</span>
              </span>
              {current ? <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
