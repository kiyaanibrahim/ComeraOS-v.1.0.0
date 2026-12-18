"use client"

import { createContext, useContext, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react"
import { ArrowDown, Ellipsis, Plus } from "lucide-react"

import { isRetailIndustry, cafeIndustry } from "@/lib/industries"
import { sells, type SetupAction, type SetupData } from "@/components/setup/model"
import type { FlowTone } from "@/components/setup/model"
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "cn"

export type SetupNodeData = {
  nodeId: string
  title: string
  subtitle?: string
  status?: "active" | "inactive"
  tone: FlowTone
  disabled?: boolean
  reason?: string
  action: SetupAction
  compact?: boolean
  selected: boolean
  preview?: boolean
}

export type SetupFlowNode = Node<SetupNodeData, "setup">

export const SetupClickContext = createContext<(data: SetupNodeData) => void>(() => {})

export const SetupMenuContext = createContext<{
  data: SetupData | null
  onAction: (action: SetupAction) => void
}>({
  data: null,
  onAction: () => {},
})

type MenuEntry = {
  label: string
  action: SetupAction
  disabled?: boolean
  reason?: string
}

function registerForStore(data: SetupData, storeId: string) {
  return data.registers.find((row) => row.locationId === storeId) ?? null
}

function cashierEntry(data: SetupData, registerId: string): MenuEntry {
  return {
    label: "Assign cashier",
    action: { type: "assign-cashier", registerId },
    disabled: !data.isOwner || data.employees.length === 0,
    reason: !data.isOwner
      ? "Only the organization owner can assign cashiers."
      : data.employees.length === 0
        ? "Add people in the Staff view first."
        : undefined,
  }
}

function staffEntry(data: SetupData, locationId: string, label = "Assign staff"): MenuEntry {
  return {
    label,
    action: { type: "assign-staff", storeId: locationId },
    disabled: !data.isOwner || data.employees.length === 0,
    reason: !data.isOwner
      ? "Only the organization owner can assign staff."
      : data.employees.length === 0
        ? "Add people in the Staff view first."
        : undefined,
  }
}

function attachedWarehouse(data: SetupData, storeId: string) {
  return data.locations.find((row) => row.kind === "warehouse" && row.parentStoreId === storeId) ?? null
}

function columnHasStaff(data: SetupData, locationId: string, extraLocationIds: string[] = []) {
  const ids = new Set([locationId, ...extraLocationIds])
  return data.assignments.some(
    (assignment) => ids.has(assignment.locationId) && data.employees.some((employee) => employee.id === assignment.employeeId),
  )
}

function storeColumnTail(data: SetupData, store: SetupData["locations"][number]) {
  const warehouse = attachedWarehouse(data, store.id)
  const register = registerForStore(data, store.id)
  if (columnHasStaff(data, store.id, warehouse ? [warehouse.id] : [])) return "staff" as const
  if (store.isActive && register) return "register" as const
  if (store.isActive && warehouse) return "warehouse" as const
  return "store" as const
}

export function menuFor(node: SetupNodeData, data: SetupData | null): MenuEntry[] {
  if (!data) return []
  const action = node.action
  if (action.type === "organization") {
    const exists = data.industries.some((industry) => industry.name.trim().toLowerCase() === cafeIndustry.label.toLowerCase())
    if (exists) return []
    return [
      {
        label: "Add industry",
        action: { type: "add-industry" },
        disabled: !data.isOwner,
        reason: data.isOwner ? undefined : "Only the organization owner can add an industry.",
      },
    ]
  }
  if (action.type === "industry") {
    const industry = data.industries.find((row) => row.id === action.id)
    if (!industry || !isRetailIndustry(industry.name)) return []
    return [
      {
        label: "Add business",
        action: { type: "add-business", industryId: industry.id, side: "right" },
        disabled: !data.isOwner,
        reason: data.isOwner ? undefined : "Only the organization owner can add a business.",
      },
    ]
  }
  if (action.type === "business") {
    return [
      { label: "Add store", action: { type: "add-store", businessId: action.id, placeId: null } },
      {
        label: "Add external warehouse",
        action: { type: "add-warehouse", businessId: action.id, placeId: null, storeId: null },
      },
    ]
  }
  if (action.type === "place") {
    const place = data.places.find((row) => row.id === action.id)
    if (!place) return []
    return [
      { label: "Add store", action: { type: "add-store", businessId: place.businessId, placeId: place.id } },
      {
        label: "Add warehouse",
        action: { type: "add-warehouse", businessId: place.businessId, placeId: place.id, storeId: null },
      },
    ]
  }
  if (action.type === "location") {
    const location = data.locations.find((row) => row.id === action.id)
    if (!location) return []
    if (location.kind === "warehouse" && location.parentStoreId) {
      const store = data.locations.find((row) => row.id === location.parentStoreId)
      if (!store || storeColumnTail(data, store) !== "warehouse") return []
      return [staffEntry(data, store.id)]
    }
    if (location.kind === "warehouse") {
      if (columnHasStaff(data, location.id)) return []
      return [staffEntry(data, location.id)]
    }
    if (!sells(location.kind) || storeColumnTail(data, location) !== "store") return []
    return [staffEntry(data, location.id)]
  }
  if (action.type === "register") return []
  if (action.type === "assign-staff") {
    const register = registerForStore(data, action.storeId)
    return register ? [staffEntry(data, action.storeId), cashierEntry(data, register.id)] : [staffEntry(data, action.storeId)]
  }
  if (action.type === "assign-cashier") {
    return [cashierEntry(data, action.registerId)]
  }
  if (action.type === "owner") {
    return [
      {
        label: "Add staff",
        action: { type: "add-employee", reportsToId: null },
        disabled: !data.isOwner,
        reason: data.isOwner ? undefined : "Only the organization owner can add staff.",
      },
    ]
  }
  if (action.type === "employee") {
    return [
      {
        label: "Add subordinate",
        action: { type: "add-employee", reportsToId: action.id },
        disabled: !data.isOwner,
        reason: data.isOwner ? undefined : "Only the organization owner can add staff.",
      },
    ]
  }
  return []
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase()
}

function namesFor(data: SetupData, rows: { employeeId: string }[]) {
  const names = rows.flatMap((row) => {
    const employee = data.employees.find((person) => person.id === row.employeeId)
    return employee ? [employee.name] : []
  })
  return [...new Set(names)]
}

function accessPeople(data: SetupData | null, action: SetupAction) {
  if (!data) return null
  if (action.type === "organization") {
    return [data.ownerName || "Owner", ...namesFor(data, data.organizationAssignments)]
  }
  if (action.type === "business") {
    return namesFor(data, data.businessAssignments.filter((row) => row.businessId === action.id))
  }
  if (action.type === "register") {
    return namesFor(data, data.registerAssignments.filter((row) => row.registerId === action.id))
  }
  if (action.type === "location") {
    const location = data.locations.find((row) => row.id === action.id)
    if (!location || !sells(location.kind)) return null
    return namesFor(data, data.assignments.filter((row) => row.locationId === action.id))
  }
  return null
}

function accessLabel(action: SetupAction) {
  if (action.type === "organization") return "Manage organization access"
  if (action.type === "business") return "Manage managers for this business"
  if (action.type === "location") return "Manage staff for this store"
  return "Manage cashiers assigned to this register"
}

function StaffAvatars({ names, label, onOpen }: { names: string[]; label: string; onOpen: () => void }) {
  const shown = names.slice(0, 2)
  const extra = names.length - shown.length
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className="nodrag nopan inline-flex shrink-0 rounded-full outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={label}
            onClick={(event) => {
              event.stopPropagation()
              onOpen()
            }}
            onKeyDown={(event) => event.stopPropagation()}
          />
        }
      >
        {names.length > 0 ? (
          <AvatarGroup>
            {shown.map((name) => (
              <Avatar key={name} size="sm" className="after:border-muted-foreground after:mix-blend-normal dark:after:mix-blend-normal">
                <AvatarFallback>{initials(name)}</AvatarFallback>
              </Avatar>
            ))}
            {extra > 0 ? <AvatarGroupCount className="border border-muted-foreground text-[10px] text-muted-foreground">+{extra}</AvatarGroupCount> : null}
          </AvatarGroup>
        ) : (
          <span className="flex size-6 items-center justify-center rounded-full border border-muted-foreground text-muted-foreground">
            <Plus className="size-3" />
          </span>
        )}
      </TooltipTrigger>
      <TooltipContent>{names.length > 0 ? names.join(", ") : label}</TooltipContent>
    </Tooltip>
  )
}

function Handles() {
  return (
    <>
      <Handle id="in" type="target" position={Position.Top} className="opacity-0" />
      <Handle id="side-in" type="target" position={Position.Left} className="opacity-0" />
      <Handle id="side-in-right" type="target" position={Position.Right} className="opacity-0" />
      <Handle id="out" type="source" position={Position.Bottom} className="opacity-0" />
      <Handle id="side-out" type="source" position={Position.Right} className="opacity-0" />
      <Handle id="side-out-left" type="source" position={Position.Left} className="opacity-0" />
    </>
  )
}

function MenuAction({
  entry,
  onAction,
}: {
  entry: MenuEntry
  onAction: (action: SetupAction) => void
}) {
  const item = (
    <button
      type="button"
      disabled={entry.disabled}
      className="flex w-full items-center rounded-md px-1.5 py-1 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
      onClick={() => onAction(entry.action)}
    >
      {entry.label}
    </button>
  )
  if (!entry.reason) return item
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="block w-full" />}>{item}</TooltipTrigger>
      <TooltipContent>{entry.reason}</TooltipContent>
    </Tooltip>
  )
}

function BusinessMenu({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointer)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onPointer)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])
  return (
    <div ref={root} className="nodrag nopan absolute top-1.5 right-1.5 z-10" onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Business menu"
        aria-expanded={open}
        className="text-muted-foreground"
        onClick={() => setOpen((current) => !current)}
      >
        <Ellipsis />
      </Button>
      {open ? (
        <Link
          href={`/app/${slug}/settings`}
          className="absolute top-1/2 left-full ml-2 flex -translate-y-1/2 items-center whitespace-nowrap rounded-lg bg-popover px-2.5 py-1.5 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 hover:bg-muted"
        >
          Business settings
        </Link>
      ) : null}
    </div>
  )
}

function AddButton({
  entries,
  visible,
  onAction,
  onOpenChange,
}: {
  entries: MenuEntry[]
  visible: boolean
  onAction: (action: SetupAction) => void
  onOpenChange: (open: boolean) => void
}) {
  const [hot, setHot] = useState(false)
  const [open, setOpen] = useState(false)
  return (
    <div
      className={cn(
        "nodrag nopan absolute top-full left-1/2 z-10 -translate-x-1/2 pt-3",
        visible || open ? "opacity-100" : "pointer-events-none opacity-0",
      )}
      onMouseEnter={() => setHot(true)}
      onMouseLeave={() => setHot(false)}
      onClick={(event) => event.stopPropagation()}
    >
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          onOpenChange(next)
        }}
      >
        <PopoverTrigger
          render={
            <Button
              type="button"
              size="icon"
              aria-label="Add"
              className={cn(
                "nodrag nopan rounded-full",
                hot
                  ? "border-transparent bg-primary text-primary-foreground hover:bg-primary"
                  : "border-border bg-muted text-muted-foreground hover:bg-muted",
              )}
            />
          }
        >
          <ArrowDown />
        </PopoverTrigger>
        <PopoverContent side="bottom" align="center" sideOffset={12} className="w-48 gap-0.5 p-1">
          {entries.map((entry) => (
            <MenuAction
              key={entry.label}
              entry={entry}
              onAction={(action) => {
                setOpen(false)
                onOpenChange(false)
                onAction(action)
              }}
            />
          ))}
        </PopoverContent>
      </Popover>
    </div>
  )
}

export function SetupNode({ data }: NodeProps<SetupFlowNode>) {
  const onClick = useContext(SetupClickContext)
  const menu = useContext(SetupMenuContext)
  const entries = menuFor(data, menu.data)
  const [hover, setHover] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const showPlus = !data.preview && entries.length > 0 && (hover || menuOpen)
  const people = accessPeople(menu.data, data.action)
  const businessId = data.action.type === "business" ? data.action.id : null
  const businessSlug = businessId && !data.preview
    ? menu.data?.businesses.find((business) => business.id === businessId)?.slug
    : null
  const openAccess = () => {
    if (data.preview) return
    if (data.action.type === "organization") menu.onAction({ type: "assign-organization" })
    if (data.action.type === "business") menu.onAction({ type: "assign-business", businessId: data.action.id })
    if (data.action.type === "register") menu.onAction({ type: "assign-cashier", registerId: data.action.id })
    if (data.action.type === "location") menu.onAction({ type: "assign-staff", storeId: data.action.id })
  }

  return (
    <div
      className="relative h-full w-full"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => onClick(data)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") onClick(data)
        }}
        className={cn(
          "pointer-events-auto relative flex h-full w-full flex-col items-center justify-center rounded-lg border border-border bg-card text-center text-foreground shadow-sm",
          data.compact ? "gap-1 px-3 py-1.5" : "px-3 py-2",
          data.preview ? "border-border bg-muted text-muted-foreground" : (hover || menuOpen) && "bg-muted",
        )}
      >
        <Handles />
        {data.compact && data.subtitle === "Register" ? (
          <span className="flex h-5 w-full items-center justify-between gap-2">
            <span className="truncate text-sm leading-5 text-muted-foreground">Register</span>
            {people ? <StaffAvatars names={people} label={accessLabel(data.action)} onOpen={openAccess} /> : null}
          </span>
        ) : data.compact && data.title === "Warehouse" ? (
          <span className="flex h-5 w-full items-center justify-center truncate text-center text-sm leading-5 text-muted-foreground">{data.subtitle}</span>
        ) : (
          <span className="flex w-full flex-col items-center gap-1.5">
            <span className="flex h-4 max-w-full items-center justify-center gap-1 truncate text-[11px] leading-4 text-muted-foreground">
              {data.subtitle}
              {data.status ? (
                <span
                  className={cn("size-1 shrink-0 rounded-full", data.status === "active" ? "bg-positive" : "bg-destructive")}
                  aria-label={data.status === "active" ? "Active" : "Inactive"}
                />
              ) : null}
            </span>
            <span className="flex h-5 w-full items-center justify-center truncate text-sm leading-5 font-medium">{data.title}</span>
            {people ? <span className="mt-0.5"><StaffAvatars names={people} label={accessLabel(data.action)} onOpen={openAccess} /></span> : null}
          </span>
        )}
      </div>
      {businessSlug ? <BusinessMenu slug={businessSlug} /> : null}
      {entries.length > 0 ? (
        <AddButton entries={entries} visible={showPlus} onOpenChange={setMenuOpen} onAction={menu.onAction} />
      ) : null}
    </div>
  )
}

export const setupNodeTypes = { setup: SetupNode }
