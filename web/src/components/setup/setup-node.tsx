"use client"

import { createContext, useContext, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react"
import { ArrowDown, Ellipsis, Plus } from "lucide-react"

import { isRetailIndustry, cafeIndustry } from "@/lib/industries"
import { sells, type FlowStaffRow, type SetupAction, type SetupData } from "@/components/setup/model"
import type { FlowTone } from "@/components/setup/model"
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "cn"

export type SetupNodeData = {
  nodeId: string
  title: string
  subtitle?: string
  detail?: string
  staffRows?: FlowStaffRow[]
  status?: "active" | "inactive"
  tone: FlowTone
  disabled?: boolean
  reason?: string
  action: SetupAction
  compact?: boolean
  openedAt?: string | null
  selected: boolean
  preview?: boolean
  readOnly?: boolean
  showAdd?: boolean
  openAdd?: boolean
  addSide?: "bottom" | "right"
  reveal?: number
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

const sessionOverdue = 18 * 60 * 60 * 1000

function RegisterTag({ openedAt }: { openedAt: string | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  const state = !openedAt ? "closed" : now - Date.parse(openedAt) >= sessionOverdue ? "overdue" : "open"
  const label = state === "open" ? "Open" : state === "overdue" ? "Overdue" : "Closed"
  const variant = state === "open" ? "positive" : state === "overdue" ? "warning" : "secondary"
  return (
    <Badge variant={variant} className="h-4 px-1.5 text-[10px]">
      {label}
    </Badge>
  )
}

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
      ? data.company.kind === "personal" ? "Only the owner can assign cashiers." : "Only the company owner can assign cashiers."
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
      ? data.company.kind === "personal" ? "Only the owner can assign staff." : "Only the company owner can assign staff."
      : data.employees.length === 0
        ? "Add people in the Staff view first."
        : undefined,
  }
}

function attachedWarehouse(data: SetupData, storeId: string) {
  return data.locations.find((row) => row.kind === "warehouse" && row.parentStoreId === storeId) ?? null
}

function registerEntry(data: SetupData, store: SetupData["locations"][number]): MenuEntry[] {
  if (registerForStore(data, store.id)) return []
  const ready = Boolean(store.warehouseId)
  return [
    {
      label: "Add register",
      action: { type: "add-register", storeId: store.id },
      disabled: !ready,
      reason: ready ? undefined : "Add the store’s inventory first.",
    },
  ]
}

function storeColumnTail(data: SetupData, store: SetupData["locations"][number]) {
  const warehouse = attachedWarehouse(data, store.id)
  const register = registerForStore(data, store.id)
  if (store.isActive && register) return "register" as const
  if (store.isActive && warehouse) return "warehouse" as const
  return "store" as const
}

export function menuFor(node: SetupNodeData, data: SetupData | null): MenuEntry[] {
  if (!data) return []
  const action = node.action
  if (action.type === "company") {
    const exists = data.industries.some((industry) => industry.name.trim().toLowerCase() === cafeIndustry.label.toLowerCase())
    if (exists) return []
    return [
      {
        label: "Add industry",
        action: { type: "add-industry" },
        disabled: !data.isOwner,
        reason: data.isOwner ? undefined : data.company.kind === "personal" ? "Only the owner can add an industry." : "Only the company owner can add an industry.",
      },
    ]
  }
  if (action.type === "industry") {
    const industry = data.industries.find((row) => row.id === action.id)
    if (!industry || !isRetailIndustry(industry.name)) return []
    const entries: MenuEntry[] = []
    if (data.company.kind === "personal") {
      const exists = data.industries.some((row) => row.name.trim().toLowerCase() === cafeIndustry.label.toLowerCase())
      if (!exists) {
        entries.push({
          label: "Add industry",
          action: { type: "add-industry" },
          disabled: !data.isOwner,
          reason: data.isOwner ? undefined : "Only the owner can add an industry.",
        })
      }
    }
    entries.push({
      label: "Add business",
      action: { type: "add-business", industryId: industry.id, side: "right" },
      disabled: !data.isOwner,
      reason: data.isOwner ? undefined : data.company.kind === "personal" ? "Only the owner can add a business." : "Only the company owner can add a business.",
    })
    return entries
  }
  if (action.type === "business") {
    const entries: MenuEntry[] = [
      { label: "Add store", action: { type: "add-store", businessId: action.id, placeId: null } },
      {
        label: "Add warehouse",
        action: { type: "add-warehouse", businessId: action.id, placeId: null, storeId: null },
      },
    ]
    if (data.company.kind === "personal") {
      entries.push({
        label: "Manage managers",
        action: { type: "assign-business", businessId: action.id },
      })
    }
    return entries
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
      return [...registerEntry(data, store), staffEntry(data, store.id)]
    }
    if (location.kind === "warehouse") return [staffEntry(data, location.id)]
    if (!sells(location.kind) || storeColumnTail(data, location) !== "store") return []
    return [
      {
        label: "Add inventory",
        action: { type: "add-warehouse", businessId: location.businessId, placeId: location.placeId, storeId: location.id },
      },
      ...registerEntry(data, location),
      staffEntry(data, location.id),
    ]
  }
  if (action.type === "register") {
    const register = data.registers.find((row) => row.id === action.id)
    const store = data.locations.find((row) => row.id === register?.locationId)
    if (!store || storeColumnTail(data, store) !== "register") return []
    return [staffEntry(data, store.id), cashierEntry(data, action.id)]
  }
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
        reason: data.isOwner ? undefined : data.company.kind === "personal" ? "Only the owner can add staff." : "Only the company owner can add staff.",
      },
    ]
  }
  if (action.type === "employee") {
    return [
      {
        label: "Add subordinate",
        action: { type: "add-employee", reportsToId: action.id },
        disabled: !data.isOwner,
        reason: data.isOwner ? undefined : data.company.kind === "personal" ? "Only the owner can add staff." : "Only the company owner can add staff.",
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
  if (action.type === "company") {
    return [data.ownerName || "Owner", ...namesFor(data, data.companyAssignments)]
  }
  if (action.type === "business") {
    const managers = namesFor(data, data.businessAssignments.filter((row) => row.businessId === action.id))
    if (data.company.kind !== "personal") return managers
    return [data.ownerName || "Owner", ...namesFor(data, data.companyAssignments), ...managers]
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

function accessLabel(action: SetupAction, personal = false) {
  if (action.type === "company") return "Manage company access"
  if (action.type === "business") return personal ? "Manage access for this business" : "Manage managers for this business"
  if (action.type === "location") return "Manage staff for this store"
  return "Manage cashiers assigned to this register"
}

function editHint(action: SetupAction, personal = false) {
  if (action.type === "company") return "Manage access"
  if (action.type === "business") return personal ? "Manage access" : "Edit managers"
  if (action.type === "location") return "Edit staff"
  return "Edit cashiers"
}

function StaffRows({ rows, label, onOpen }: { rows: FlowStaffRow[]; label: string; onOpen: () => void }) {
  return (
    <div className="flex w-full flex-col gap-1.5">
      <span className="mb-1.5 flex h-4 items-center justify-center text-[11px] leading-4 text-muted-foreground">Assigned staff</span>
      <span className="flex h-4 items-center justify-between px-2 text-[10px] leading-4 text-muted-foreground">
        <span>Name</span>
        <span>Position</span>
      </span>
      <button
        type="button"
        className="nodrag nopan flex w-full flex-col gap-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation()
          onOpen()
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {rows.map((row, index) => (
          <span key={`${row.name}-${index}`} className="flex h-7 w-full items-center justify-between gap-2 rounded-md bg-muted px-2">
            <span className="truncate text-left text-xs leading-4 font-medium">{row.name}</span>
            <span className="shrink-0 text-[11px] leading-4 text-muted-foreground">{row.position}</span>
          </span>
        ))}
      </button>
    </div>
  )
}

function StaffAvatars({ names, label, onOpen, inert = false }: { names: string[]; label: string; onOpen: () => void; inert?: boolean }) {
  const shown = names.slice(0, 2)
  const extra = names.length - shown.length
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          inert ? (
            <span className="inline-flex shrink-0 rounded-full" aria-hidden="true" />
          ) : (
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
          )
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
  defaultOpen = false,
  side = "bottom",
  onAction,
  onOpenChange,
}: {
  entries: MenuEntry[]
  visible: boolean
  defaultOpen?: boolean
  side?: "bottom" | "right"
  onAction: (action: SetupAction) => void
  onOpenChange: (open: boolean) => void
}) {
  const [hot, setHot] = useState(false)
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div
      className={cn(
        "setup-add nodrag nopan absolute z-10",
        side === "right" ? "top-1/2 left-full -translate-y-1/2 pl-3" : "top-full left-1/2 -translate-x-1/2 pt-3",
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
        <PopoverContent side={side} align="center" sideOffset={12} className="w-48 gap-0.5 p-1">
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
  const [section, setSection] = useState<"card" | "staff" | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const inert = Boolean(data.preview || data.readOnly)
  const showPlus = entries.length > 0 && (Boolean(data.showAdd) || (!inert && (hover || menuOpen)))
  const people = accessPeople(menu.data, data.action)
  const businessId = data.action.type === "business" ? data.action.id : null
  const businessSlug = businessId && !inert
    ? menu.data?.businesses.find((business) => business.id === businessId)?.slug
    : null
  const openAccess = () => {
    if (inert) return
    if (data.action.type === "company") menu.onAction({ type: "assign-company" })
    if (data.action.type === "business") {
      if (menu.data?.company.kind === "personal") menu.onAction({ type: "assign-company" })
      else menu.onAction({ type: "assign-business", businessId: data.action.id })
    }
    if (data.action.type === "register") menu.onAction({ type: "assign-cashier", registerId: data.action.id })
    if (data.action.type === "location") menu.onAction({ type: "assign-staff", storeId: data.action.id })
  }
  const split = Boolean(data.staffRows?.length)
  const reveal = split ? (data.reveal ?? 1) : 0
  const cardHot = !inert && section !== "staff" && (hover || menuOpen)
  const staffHot = !inert && section === "staff"
  const identity = data.compact && data.subtitle === "Register" ? (
    <>
      <RegisterTag openedAt={data.openedAt ?? null} />
      <span className="flex h-5 w-full items-center justify-center text-sm leading-5 font-medium text-foreground">Register</span>
    </>
  ) : data.compact && data.title === "Inventory" ? (
    <span className="flex h-5 w-full items-center justify-center truncate text-center text-sm leading-5 font-medium text-foreground">{data.subtitle}</span>
  ) : (
    <>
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
      {data.detail ? (
        <span className="flex h-4 max-w-full items-center justify-center truncate text-[11px] leading-4 text-muted-foreground">{data.detail}</span>
      ) : null}
    </>
  )

  return (
    <div
      className="relative h-full w-full"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => {
        setHover(false)
        setSection(null)
      }}
    >
      <div
        role={reveal === 0 && !inert ? "button" : undefined}
        tabIndex={reveal === 0 && !inert ? 0 : undefined}
        onClick={reveal === 0 && !inert ? () => onClick(data) : undefined}
        onKeyDown={reveal === 0 && !inert ? (event) => {
          if (event.key === "Enter" || event.key === " ") onClick(data)
        } : undefined}
        className={cn(
          "pointer-events-auto relative flex h-full w-full flex-col overflow-hidden rounded-lg border border-border bg-card text-center text-foreground shadow-sm",
          data.preview ? "border-border bg-muted text-muted-foreground" : cardHot && "bg-muted",
        )}
      >
        <Handles />
        {reveal < 1 ? (
          <div
            className={cn(
              "flex h-full w-full flex-col",
              data.compact ? "items-center justify-center gap-1 px-3 py-1.5" : "items-center justify-center px-3 py-2",
              reveal > 0 && "pointer-events-none absolute inset-0",
            )}
            style={{ opacity: 1 - reveal }}
          >
            {data.compact && data.title === "Inventory" ? (
              identity
            ) : (
              <span className="flex w-full flex-col items-center gap-1.5">
                {identity}
                {people ? <span className="mt-0.5"><StaffAvatars names={people} label={accessLabel(data.action, menu.data?.company.kind === "personal")} onOpen={openAccess} inert={inert} /></span> : null}
              </span>
            )}
          </div>
        ) : null}
        {reveal > 0 && data.staffRows?.length ? (
          <div className={cn("flex h-full w-full flex-col items-stretch justify-start", reveal < 1 && "pointer-events-none absolute inset-0")} style={{ opacity: reveal }}>
            <div
              role="button"
              tabIndex={0}
              onMouseEnter={() => setSection("card")}
              onClick={() => onClick(data)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") onClick(data)
              }}
              className="flex w-full flex-col items-center gap-1.5 rounded-t-lg px-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {identity}
            </div>
            <div
              onMouseEnter={() => setSection("staff")}
              onClick={(event) => {
                event.stopPropagation()
                openAccess()
              }}
              className="nodrag nopan relative mx-2 mb-3 cursor-pointer overflow-hidden rounded-lg border border-border bg-card"
            >
              <div className="px-2 py-2">
                <StaffRows rows={data.staffRows} label={accessLabel(data.action, menu.data?.company.kind === "personal")} onOpen={openAccess} />
              </div>
              <span
                className={cn(
                  "pointer-events-none absolute inset-0 flex items-center justify-center bg-muted text-sm font-medium tracking-tight text-foreground transition-opacity duration-150 ease-out",
                  staffHot ? "opacity-100" : "opacity-0",
                )}
              >
                {editHint(data.action, menu.data?.company.kind === "personal")}
              </span>
            </div>
          </div>
        ) : null}
      </div>
      {businessSlug ? <BusinessMenu slug={businessSlug} /> : null}
      {data.openAdd && entries.length > 0 ? (
        <div className="setup-add nodrag nopan absolute top-full left-1/2 z-10 flex -translate-x-1/2 flex-col items-center pt-3">
          <Button type="button" size="icon" aria-label="Add" className="rounded-full">
            <ArrowDown />
          </Button>
          <div className="mt-2 w-48 rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            {entries.map((entry) => (
              <MenuAction key={entry.label} entry={entry} onAction={menu.onAction} />
            ))}
          </div>
        </div>
      ) : entries.length > 0 ? (
        <AddButton entries={entries} visible={showPlus} defaultOpen={Boolean(data.openAdd)} side={data.addSide ?? "bottom"} onOpenChange={setMenuOpen} onAction={menu.onAction} />
      ) : null}
    </div>
  )
}

export const setupNodeTypes = { setup: SetupNode }
