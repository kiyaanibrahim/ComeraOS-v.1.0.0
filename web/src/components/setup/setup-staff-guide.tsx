"use client"

import { Check, ChevronRight } from "lucide-react"
import { cn } from "cn"

import { sells, type SetupAction, type SetupData } from "@/components/setup/model"

export type StaffGuideId = "toggle" | "add" | "assign"

export type StaffGuideItem = {
  id: StaffGuideId
  label: string
  detail: string
  done: boolean
  ready: boolean
  view: "organization" | "staff" | null
  action: SetupAction | null
}

function firstStore(data: SetupData | null) {
  if (!data) return null
  const business = data.businesses[0] ?? null
  return data.locations.find((row) => sells(row.kind) && (!business || row.businessId === business.id)) ?? null
}

function staffAssigned(data: SetupData | null) {
  if (!data) return false
  return data.assignments.length > 0
    || data.registerAssignments.length > 0
    || data.organizationAssignments.length > 0
    || data.businessAssignments.length > 0
}

export function setupStaffGuide(data: SetupData | null, view: "organization" | "staff"): StaffGuideItem[] {
  const store = firstStore(data)
  const hasStaff = (data?.employees.length ?? 0) > 0
  const assigned = staffAssigned(data)

  return [
    {
      id: "toggle",
      label: "Staff toggle",
      detail: view === "staff" ? "The canvas is showing Staff" : "Switch the canvas from Organization to Staff",
      done: view === "staff" || hasStaff,
      ready: true,
      view: "staff",
      action: null,
    },
    {
      id: "add",
      label: "Add staff",
      detail: hasStaff ? `${data?.employees.length} in the directory` : "Add people to the directory",
      done: hasStaff,
      ready: true,
      view: "staff",
      action: { type: "add-employee", reportsToId: null },
    },
    {
      id: "assign",
      label: "Assign staff",
      detail: assigned
        ? "People are assigned"
        : store
          ? `Assign people to ${store.name}`
          : "Assign people to the store or register",
      done: assigned,
      ready: hasStaff && Boolean(store),
      view: "organization",
      action: store ? { type: "assign-staff", storeId: store.id } : null,
    },
  ]
}

export function SetupStaffGuide({
  items,
  onSelect,
}: {
  items: StaffGuideItem[]
  onSelect: (item: StaffGuideItem) => void
}) {
  const currentId = items.find((item) => !item.done)?.id ?? null

  return (
    <ol className="flex w-full flex-col gap-2" aria-label="Staff guide">
      {items.map((item, index) => {
        const current = item.id === currentId
        const clickable = item.ready
        return (
          <li key={item.id}>
            <button
              type="button"
              disabled={!clickable}
              onClick={() => onSelect(item)}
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
