"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Background, Controls, Position, ReactFlow, useReactFlow, type NodeChangeset } from "@xyflow/react"
import "@xyflow/react/dist/style.css"

import { layoutForest, companyRoots, setupAccessHeight, setupCardHeight, setupCardWidth, setupCompactHeight, setupGrid, setupNodeHeight, setupStep, stockLinks } from "@/components/setup/graph"
import {
  type FlowItem,
  type SetupAction,
  type SetupData,
  addressLine,
  asChannel,
  asKind,
  opensDialog,
  resolvedWarehouseId,
} from "@/components/setup/model"
import { setupEdgeTypes } from "@/components/setup/centered-edge"
import { SetupDialog } from "@/components/setup/setup-dialogs"
import { SetupClickContext, SetupMenuContext, menuFor, setupNodeTypes, type SetupFlowNode, type SetupNodeData } from "@/components/setup/setup-node"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { assignRetailIndustry, ensureRetailIndustry } from "@/lib/industries"
import { createClient } from "@/lib/supabase/client"

async function openRegisterSessions(supabase: ReturnType<typeof createClient>, businessIds: string[]) {
  if (businessIds.length === 0) return new Map<string, string>()
  const result = await supabase.from("register_sessions").select("register_id, opened_at").in("business_id", businessIds).eq("status", "open")
  if (result.error) return null
  return new Map((result.data ?? []).map((row) => [row.register_id, row.opened_at]))
}

type View = "operations" | "staff"
type Point = { x: number; y: number }
type Pose = { x: number; y: number; h: number }

const viewMotion = 200

function staffRowIndex(data: SetupData) {
  const map = new Map<string, NonNullable<FlowItem["staffRows"]>>()
  const walk = (item: FlowItem) => {
    if (item.staffRows?.length) map.set(item.id, item.staffRows)
    for (const child of item.children) walk(child)
  }
  for (const root of companyRoots(data, true)) walk(root)
  return map
}

function easeOut(progress: number) {
  return 1 - (1 - progress) ** 3
}

function flowHandles(width: number, height: number) {
  return [
    { id: "in", type: "target" as const, position: Position.Top, x: width / 2, y: 0 },
    { id: "out", type: "source" as const, position: Position.Bottom, x: width / 2, y: height },
    { id: "side-in", type: "target" as const, position: Position.Left, x: 0, y: height / 2 },
    { id: "side-in-right", type: "target" as const, position: Position.Right, x: width, y: height / 2 },
    { id: "side-out", type: "source" as const, position: Position.Right, x: width, y: height / 2 },
    { id: "side-out-left", type: "source" as const, position: Position.Left, x: 0, y: height / 2 },
  ]
}

function descendantIds(id: string, children: Map<string, string[]>) {
  const ids = [id]
  for (let index = 0; index < ids.length; index += 1) ids.push(...(children.get(ids[index]) ?? []))
  return ids
}

const gridSize = setupGrid
const minGap = setupStep

const halfStep = setupGrid / 2

function onGrid(value: number) {
  return Math.round((value - halfStep) / setupGrid) * setupGrid + halfStep
}

function fullStep(origin: number, value: number) {
  return origin + Math.trunc((value - origin) / setupGrid) * setupGrid
}

function cardHeight(node?: { compact?: boolean; action: SetupAction; subtitle?: string; detail?: string; staffRows?: { name: string }[] } | null) {
  if (!node) return setupCardHeight
  return setupNodeHeight(node.action, node.compact, node.subtitle, node.detail, node.staffRows?.length ?? 0)
}

type Box = { x: number; y: number; w: number; h: number }

function collides(a: Box, b: Box) {
  const gap = a.h <= setupCompactHeight || b.h <= setupCompactHeight ? setupGrid : minGap
  const clearX = a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x
  const clearY = a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y
  return !clearX && !clearY
}

function overlapArea(a: Box, b: Box) {
  const width = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return width > 0 && height > 0 ? width * height : 0
}

function fitEase(progress: number) {
  return 1 - (1 - progress) ** 3
}

function FitTop({
  nodeCount,
  layoutKey,
  resetKey,
  fittedView,
  onFitted,
}: {
  nodeCount: number
  layoutKey: string
  resetKey: number
  fittedView: { current: { x: number; y: number; zoom: number } | null }
  onFitted?: () => void
}) {
  const instance = useReactFlow()
  const fitted = useRef(false)
  const onFittedRef = useRef(onFitted)
  onFittedRef.current = onFitted
  const fit = (animate: boolean) => {
    const placed = instance.getNodes()
    const canvasEl = document.querySelector(".react-flow")
    const canvas = canvasEl?.clientHeight ?? 0
    const canvasWidth = canvasEl?.clientWidth ?? 0
    const measured = placed.length > 0 && placed.every((node) => (node.measured?.width ?? 0) > 0 && (node.measured?.height ?? 0) > 0)
    if (!measured || placed.length === 0 || canvas === 0 || canvasWidth === 0) return false
    const contentTop = Math.min(...placed.map((node) => node.position.y))
    const contentBottom = Math.max(...placed.map((node) => node.position.y + (node.measured?.height ?? setupCardHeight)))
    const contentLeft = Math.min(...placed.map((node) => node.position.x))
    const contentRight = Math.max(...placed.map((node) => node.position.x + (node.measured?.width ?? setupCardWidth)))
    const contentHeight = Math.max(contentBottom - contentTop, 1)
    const contentWidth = Math.max(contentRight - contentLeft, 1)
    const topInset = 64
    const bottomInset = 28
    const sideInset = 40
    const availableHeight = Math.max(canvas - topInset - bottomInset, 1)
    const availableWidth = Math.max(canvasWidth - sideInset * 2, 1)
    const fitZoom = Math.min(availableHeight / contentHeight, availableWidth / contentWidth, 1.1)
    const nextZoom = Math.max(0.4, fitZoom * 0.84)
    const nextView = {
      x: canvasWidth / 2 - (contentLeft + contentWidth / 2) * nextZoom,
      y: topInset + availableHeight / 2 - (contentTop + contentHeight / 2) * nextZoom,
      zoom: nextZoom,
    }
    fitted.current = true
    fittedView.current = nextView
    void instance.setViewport(
      nextView,
      animate ? { duration: 280, ease: fitEase, interpolate: "smooth" } : undefined
    )
    onFittedRef.current?.()
    return true
  }

  useEffect(() => {
    let cancelled = false
    let tries = 0
    let frame = 0
    const run = () => {
      if (cancelled) return
      const animate = fitted.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      if (!fit(animate) && tries < 16) {
        tries += 1
        frame = requestAnimationFrame(run)
      }
    }
    frame = requestAnimationFrame(run)
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [instance, nodeCount, resetKey])

  useEffect(() => {
    const canvasEl = document.querySelector(".react-flow")
    if (!canvasEl) return
    const observer = new ResizeObserver(() => {
      if (!fitted.current) return
      fit(false)
    })
    observer.observe(canvasEl)
    return () => observer.disconnect()
  }, [instance, layoutKey])

  return null
}

export function CompanySetup({
  companyId,
  embedded = false,
  onDataChange,
  requestedAction = null,
  onRequestedActionHandled,
  requestedView = null,
  onRequestedViewHandled,
  onViewChange,
  layoutKey = "default",
  reserveClose = false,
  resetOnLeft = false,
  reloadKey = 0,
}: {
  companyId: string
  embedded?: boolean
  onDataChange?: (data: SetupData | null) => void
  requestedAction?: SetupAction | null
  onRequestedActionHandled?: () => void
  requestedView?: View | null
  onRequestedViewHandled?: () => void
  onViewChange?: (view: View) => void
  layoutKey?: string
  reserveClose?: boolean
  resetOnLeft?: boolean
  reloadKey?: number
}) {
  const supabase = useMemo(() => createClient(), [])
  const [data, setData] = useState<SetupData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<View>("operations")
  const [blend, setBlend] = useState<{ from: Map<string, Pose>; started: number } | null>(null)
  const [frameTime, setFrameTime] = useState(0)
  const viewRef = useRef(view)
  const poses = useRef<Map<string, Pose>>(new Map())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<SetupAction | null>(null)
  const [placed, setPlaced] = useState<Record<string, Point>>({})
  const [resetKey, setResetKey] = useState(0)
  const [viewMoved, setViewMoved] = useState(false)
  const fittedView = useRef<{ x: number; y: number; zoom: number } | null>(null)
  const [swapPreview, setSwapPreview] = useState<{ draggedId: string; targetId: string } | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const placedRef = useRef(placed)
  placedRef.current = placed
  const skipClick = useRef(false)
  const dragStart = useRef<Point | null>(null)

  const load = useCallback(async () => {
    const [orgResult, authResult] = await Promise.all([
      supabase.from("companies").select("id, name, kind, owner_id").eq("id", companyId).maybeSingle(),
      supabase.auth.getUser(),
    ])
    if (orgResult.error || !orgResult.data) {
      setError(orgResult.error?.message ?? "This setup is not available.")
      setData(null)
      return
    }
    const company = orgResult.data
    const userId = authResult.data.user?.id ?? ""
    const [profileResult, businessResult, employeeResult] = await Promise.all([
      supabase.from("profiles").select("display_name").eq("id", company.owner_id).maybeSingle(),
      supabase.from("businesses").select("id, name, slug, industry_id, map_position").eq("company_id", company.id).order("map_position"),
      supabase.from("company_employees").select("id, display_name, email, phone, job_title, reports_to_id").eq("company_id", company.id).order("display_name"),
    ])
    const failed = profileResult.error ?? businessResult.error ?? employeeResult.error
    if (failed) {
      setError(failed.message)
      return
    }
    const loadedBusinesses = businessResult.data ?? []
    const retail = userId === company.owner_id
      ? await assignRetailIndustry(supabase, company.id)
      : await ensureRetailIndustry(supabase, company.id)
    if (retail.error || !retail.id) {
      setError(retail.error ?? "Couldn't save the retail industry.")
      return
    }
    const industryResult = await supabase.from("company_industries").select("id, name").eq("company_id", company.id).order("name")
    if (industryResult.error) {
      setError(industryResult.error.message)
      return
    }
    const businesses = loadedBusinesses.map((business) => ({ ...business, industry_id: business.industry_id ?? retail.id }))
    const businessIds = businesses.map((business) => business.id)
    const employees = employeeResult.data ?? []
    const employeeIds = employees.map((employee) => employee.id)
    const [placeResult, locationResult, registerResult, assignmentResult, companyAssignmentResult, businessAssignmentResult, registerAssignmentResult, sessionResult, categoryResult] = await Promise.all([
      businessIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("places").select("id, business_id, name, address").in("business_id", businessIds).order("name"),
      businessIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("locations").select("id, business_id, place_id, name, kind, address, is_active, fulfillment_warehouse_id, parent_store_id, stock_warehouse_id, sales_channel").in("business_id", businessIds).order("name"),
      businessIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("registers").select("id, business_id, location_id, name").in("business_id", businessIds).order("name"),
      employeeIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("employee_store_assignments").select("employee_id, location_id").in("employee_id", employeeIds),
      supabase.from("employee_company_assignments").select("employee_id").eq("company_id", company.id),
      businessIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("employee_business_assignments").select("employee_id, business_id").in("business_id", businessIds),
      employeeIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("employee_register_assignments").select("employee_id, register_id").in("employee_id", employeeIds),
      businessIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("register_sessions").select("register_id, opened_at").in("business_id", businessIds).eq("status", "open"),
      businessIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("categories").select("business_id, tracks_imei").in("business_id", businessIds).eq("tracks_imei", true),
    ])
    const childError = placeResult.error ?? locationResult.error ?? registerResult.error ?? assignmentResult.error ?? companyAssignmentResult.error ?? businessAssignmentResult.error ?? registerAssignmentResult.error ?? sessionResult.error ?? categoryResult.error
    if (childError) {
      setError(childError.message)
      return
    }
    setError(null)
    const locations = (locationResult.data ?? []).map((row) => ({
      id: row.id,
      businessId: row.business_id,
      placeId: row.place_id,
      name: row.name,
      kind: asKind(row.kind),
      line: addressLine(row.address),
      isActive: row.is_active,
      parentStoreId: row.parent_store_id,
      stockWarehouseId: row.stock_warehouse_id,
      warehouseId: null as string | null,
      channel: asChannel(row.sales_channel),
    }))
    for (const location of locations) location.warehouseId = resolvedWarehouseId(locations, location.id)
    const openSessions = new Map((sessionResult.data ?? []).map((row) => [row.register_id, row.opened_at]))
    setData({
      company: { id: company.id, name: company.name, kind: company.kind === "personal" ? "personal" : "company", ownerId: company.owner_id },
      ownerName: profileResult.data?.display_name || "Owner",
      isOwner: userId === company.owner_id,
      industries: (industryResult.data ?? []).map((row) => ({ id: row.id, name: row.name })),
      businesses: businesses.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        industryId: row.industry_id,
        mapPosition: row.map_position,
      })),
      places: (placeResult.data ?? []).map((row) => ({
        id: row.id,
        businessId: row.business_id,
        name: row.name,
        line: addressLine(row.address),
      })),
      locations,
      registers: (registerResult.data ?? []).map((row) => ({
        id: row.id,
        businessId: row.business_id,
        locationId: row.location_id,
        name: row.name,
        openedAt: openSessions.get(row.id) ?? null,
      })),
      employees: employees.map((row) => ({
        id: row.id,
        name: row.display_name,
        email: row.email ?? "",
        phone: row.phone ?? "",
        title: row.job_title ?? "",
        reportsToId: row.reports_to_id,
      })),
      assignments: (assignmentResult.data ?? []).map((row) => ({
        employeeId: row.employee_id,
        locationId: row.location_id,
      })),
      companyAssignments: (companyAssignmentResult.data ?? []).map((row) => ({
        employeeId: row.employee_id,
      })),
      businessAssignments: (businessAssignmentResult.data ?? []).map((row) => ({
        employeeId: row.employee_id,
        businessId: row.business_id,
      })),
      registerAssignments: (registerAssignmentResult.data ?? []).map((row) => ({
        employeeId: row.employee_id,
        registerId: row.register_id,
      })),
      electronics: businesses.flatMap((business) =>
        (categoryResult.data ?? []).some((row) => row.business_id === business.id)
          ? [{ businessId: business.id, name: business.name, slug: business.slug, industryId: business.industry_id }]
          : [],
      ),
    })
  }, [companyId, supabase])

  useEffect(() => {
    void load()
  }, [load, reloadKey])

  useEffect(() => {
    onDataChange?.(data)
  }, [data, onDataChange])

  useEffect(() => {
    onViewChange?.(view)
  }, [onViewChange, view])

  const handledAction = useRef(onRequestedActionHandled)
  handledAction.current = onRequestedActionHandled
  const handledView = useRef(onRequestedViewHandled)
  handledView.current = onRequestedViewHandled

  useEffect(() => {
    if (!requestedView) return
    setView(requestedView)
    handledView.current?.()
  }, [requestedView])

  useEffect(() => {
    if (!requestedAction || !data) return
    const staffAction = requestedAction.type === "add-employee" || requestedAction.type === "employee" || requestedAction.type === "owner"
    const nextView = staffAction ? "staff" : "operations"
    if (view !== nextView) setView(nextView)
    if (opensDialog(requestedAction)) setDialog(requestedAction)
    handledAction.current?.()
  }, [data, requestedAction, view])

  const businessKey = data?.businesses.map((business) => business.id).join(",") ?? ""
  useEffect(() => {
    if (!businessKey) return
    const businessIds = businessKey.split(",")
    let stopped = false
    const refresh = async () => {
      const open = await openRegisterSessions(supabase, businessIds)
      if (stopped || !open) return
      setData((current) => {
        if (!current) return current
        let changed = false
        const registers = current.registers.map((register) => {
          const openedAt = open.get(register.id) ?? null
          if (register.openedAt === openedAt) return register
          changed = true
          return { ...register, openedAt }
        })
        return changed ? { ...current, registers } : current
      })
    }
    const channel = supabase
      .channel(`setup-register-sessions-${companyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "register_sessions" }, () => {
        void refresh()
      })
      .subscribe()
    const poll = window.setInterval(() => { void refresh() }, 15000)
    const onFocus = () => { void refresh() }
    window.addEventListener("focus", onFocus)
    return () => {
      stopped = true
      window.clearInterval(poll)
      window.removeEventListener("focus", onFocus)
      void supabase.removeChannel(channel)
    }
  }, [businessKey, companyId, supabase])

  const layout = useMemo(() => {
    if (!data) return null
    const laid = layoutForest(companyRoots(data, view === "staff"))
    const positions = new Map(laid.nodes.map((node) => [node.id, node.position]))
    const links = stockLinks(data, positions)
    const children = new Map<string, string[]>()
    for (const node of laid.nodes) {
      if (!node.parentId) continue
      const list = children.get(node.parentId) ?? []
      list.push(node.id)
      children.set(node.parentId, list)
    }
    return { laid, links, children }
  }, [data, view])

  if (viewRef.current !== view) {
    viewRef.current = view
    setBlend({ from: new Map(poses.current), started: performance.now() })
  }

  const motion = blend ? easeOut(Math.min(1, Math.max(0, (frameTime - blend.started) / viewMotion))) : 1
  const heldStaff = blend && view === "operations" && data ? staffRowIndex(data) : null
  const reveal = blend ? (view === "staff" ? motion : 1 - motion) : view === "staff" ? 1 : 0

  const swapTarget = useCallback((id: string, position: Point) => {
    if (!layout) return ""
    const dragged = layout.laid.nodes.find((node) => node.id === id)
    if (!dragged || dragged.action.type !== "business") return ""
    const current = placedRef.current
    const pointOf = (nodeId: string) => current[nodeId] ?? layout.laid.nodes.find((node) => node.id === nodeId)?.position ?? { x: 0, y: 0 }
    const start = dragStart.current ?? pointOf(id)
    const card = { x: fullStep(start.x, position.x), y: fullStep(start.y, position.y), w: setupCardWidth, h: setupAccessHeight }
    let targetId = ""
    let covered = 0
    for (const node of layout.laid.nodes) {
      if (node.action.type !== "business" || node.id === id) continue
      const point = pointOf(node.id)
      const area = overlapArea(card, { ...point, w: setupCardWidth, h: setupAccessHeight })
      if (area > covered) {
        covered = area
        targetId = node.id
      }
    }
    return targetId
  }, [layout])

  const graph = useMemo(() => {
    if (!layout) return { nodes: [] as SetupFlowNode[], edges: [] }
    const layoutPoint = new Map(layout.laid.nodes.map((node) => [node.id, node.position]))
    const parentOf = new Map(layout.laid.nodes.map((node) => [node.id, node.parentId]))
    const pointOf = (nodeId: string): Point => {
      const saved = placed[nodeId]
      if (saved) return saved
      const own = layoutPoint.get(nodeId) ?? { x: 0, y: 0 }
      let parent = parentOf.get(nodeId) ?? null
      while (parent) {
        const moved = placed[parent]
        const origin = layoutPoint.get(parent)
        if (moved && origin) return { x: own.x + moved.x - origin.x, y: own.y + moved.y - origin.y }
        parent = parentOf.get(parent) ?? null
      }
      return own
    }
    const start = dragStart.current
    const preview = swapPreview && start ? (() => {
      const from = pointOf(swapPreview.draggedId)
      const to = pointOf(swapPreview.targetId)
      const draggedBy = { x: from.x - start.x, y: from.y - start.y }
      const draggedIds = descendantIds(swapPreview.draggedId, layout.children)
      const targetIds = new Set(descendantIds(swapPreview.targetId, layout.children))
      const ghosts = new Map<string, Point>()
      const shifted = new Map<string, Point>()
      for (const nodeId of draggedIds) {
        const point = pointOf(nodeId)
        ghosts.set(nodeId, { x: point.x - draggedBy.x + to.x - start.x, y: point.y - draggedBy.y + to.y - start.y })
      }
      for (const nodeId of targetIds) {
        const point = pointOf(nodeId)
        shifted.set(nodeId, { x: point.x + start.x - to.x, y: point.y + start.y - to.y })
      }
      return { ghosts, shifted, draggedIds: new Set(draggedIds), targetIds }
    })() : null
    const placedPose = (id: string, point: Point, height: number) => {
      const from = blend?.from.get(id)
      if (!from || motion >= 1) return { point, height }
      return {
        point: { x: from.x + (point.x - from.x) * motion, y: from.y + (point.y - from.y) * motion },
        height: from.h + (height - from.h) * motion,
      }
    }
    const nodes: SetupFlowNode[] = layout.laid.nodes.map((node) => {
      const at = placedPose(node.id, pointOf(node.id), cardHeight(node))
      return {
      id: node.id,
      type: "setup",
      className: preview?.targetIds.has(node.id) ? "swap-hidden" : undefined,
      position: at.point,
      width: setupCardWidth,
      height: at.height,
      measured: { width: setupCardWidth, height: at.height },
      handles: flowHandles(setupCardWidth, at.height),
      data: {
        nodeId: node.id,
        title: node.title,
        subtitle: node.subtitle,
        detail: node.detail,
        staffRows: heldStaff?.get(node.id) ?? node.staffRows,
        reveal,
        status: node.status,
        tone: node.tone,
        disabled: node.disabled,
        reason: node.reason,
        action: node.action,
        compact: node.compact,
        openedAt: node.openedAt,
        selected: node.id === selectedId,
      },
      style: {
        width: setupCardWidth,
        height: at.height,
        background: "transparent",
        border: "none",
        padding: 0,
        boxShadow: "none",
        pointerEvents: "all",
        overflow: "visible",
        visibility: "visible",
      },
    }})
    if (preview) {
      for (const node of layout.laid.nodes) {
        const at = preview.ghosts.get(node.id) ?? preview.shifted.get(node.id)
        if (!at) continue
        nodes.push({
          id: `preview:${node.id}`,
          type: "setup",
          className: "swap-preview",
          draggable: false,
          position: at,
          width: setupCardWidth,
          height: cardHeight(node),
          measured: { width: setupCardWidth, height: cardHeight(node) },
          handles: flowHandles(setupCardWidth, cardHeight(node)),
          data: {
            nodeId: node.id,
            title: node.title,
            subtitle: node.subtitle,
            detail: node.detail,
            staffRows: node.staffRows,
            status: node.status,
            tone: node.tone,
            disabled: node.disabled,
            reason: node.reason,
            action: node.action,
            compact: node.compact,
            openedAt: node.openedAt,
            selected: false,
            preview: true,
          },
          style: {
            width: setupCardWidth,
            height: cardHeight(node),
            background: "transparent",
            border: "none",
            padding: 0,
            boxShadow: "none",
            pointerEvents: "none",
            overflow: "visible",
            visibility: "visible",
          },
        })
      }
    }
    const treeEdges = [...layout.laid.edges, ...layout.links]
    const shownEdges = preview ? treeEdges.flatMap((edge) => {
      const covered = (nodeId: string) => preview.draggedIds.has(nodeId) || preview.targetIds.has(nodeId)
      if (!covered(edge.source) && !covered(edge.target)) return [edge]
      const ghost = {
        ...edge,
        id: `preview:${edge.id}`,
        source: covered(edge.source) ? `preview:${edge.source}` : edge.source,
        target: covered(edge.target) ? `preview:${edge.target}` : edge.target,
        className: "swap-preview",
      }
      const held = preview.draggedIds.has(edge.source) && preview.draggedIds.has(edge.target)
      return held ? [edge, ghost] : [ghost]
    }) : treeEdges
    const moving = new Set(draggingId ? descendantIds(draggingId, layout.children) : [])
    const placedNodes = new Map(nodes.map((node) => [node.id, node]))
    const railY = new Map<string, number>()
    for (const edge of shownEdges) {
      if ("sourceHandle" in edge && edge.sourceHandle && edge.sourceHandle !== "out") continue
      const source = placedNodes.get(edge.source)
      const target = placedNodes.get(edge.target)
      if (!source || !target) continue
      const bottom = source.position.y + (source.height ?? setupCardHeight)
      const mid = bottom + (target.position.y - bottom) / 2
      const current = railY.get(edge.source)
      railY.set(edge.source, current === undefined ? mid : Math.min(current, mid))
    }
    const edges = shownEdges.map((edge) => {
      const bare = (nodeId: string) => nodeId.startsWith("preview:") ? nodeId.slice("preview:".length) : nodeId
      const traveling = moving.has(bare(edge.source)) || moving.has(bare(edge.target))
      const stock = "dashed" in edge && edge.dashed
      const prior = "className" in edge && typeof edge.className === "string" ? edge.className : ""
      const sideLink = "sourceHandle" in edge && edge.sourceHandle && edge.sourceHandle !== "out"
      const centerY = railY.get(edge.source)
      return {
        ...edge,
        className: [prior, traveling ? "drag-line" : ""].filter(Boolean).join(" ") || undefined,
        type: sideLink ? "smoothstep" as const : "centered" as const,
        ...(sideLink ? { pathOptions: { borderRadius: 0, offset: setupGrid } } : { data: { centerY } }),
        style: { stroke: "var(--muted-foreground)", strokeWidth: 1.5, strokeDasharray: stock ? "4 4" : undefined },
      }
    })
    return { nodes, edges }
  }, [layout, placed, selectedId, swapPreview, draggingId, blend, motion, heldStaff, reveal])

  useEffect(() => {
    const map = new Map<string, Pose>()
    for (const node of graph.nodes) {
      if (node.id.startsWith("preview:")) continue
      map.set(node.id, { x: node.position.x, y: node.position.y, h: node.height ?? setupCardHeight })
    }
    poses.current = map
  })

  useEffect(() => {
    if (!blend) return
    let frame = 0
    const tick = (time: number) => {
      const done = time - blend.started >= viewMotion
      setFrameTime(done ? blend.started + viewMotion : time)
      if (done) {
        frame = requestAnimationFrame(() => setBlend(null))
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [blend])

  const shiftGroup = useCallback((id: string, position: Point, passThroughBusinesses: boolean, fromStart: boolean) => {
    if (!layout) return
    setPlaced((current) => {
      const pointOf = (nodeId: string, source: Record<string, Point>) => {
        if (source[nodeId]) return source[nodeId]
        return layout.laid.nodes.find((node) => node.id === nodeId)?.position ?? { x: 0, y: 0 }
      }
      const moving = new Set(descendantIds(id, layout.children))
      const dragged = layout.laid.nodes.find((node) => node.id === id)
      const passing = passThroughBusinesses && dragged?.action.type === "business"
        ? new Set(layout.laid.nodes.flatMap((node) => node.action.type === "business" && node.id !== id ? descendantIds(node.id, layout.children) : []))
        : new Set<string>()
      const now = pointOf(id, current)
      const start = fromStart ? dragStart.current ?? now : now
      const draggedBy = { x: now.x - start.x, y: now.y - start.y }
      const base = (nodeId: string) => {
        const point = pointOf(nodeId, current)
        return moving.has(nodeId) ? { x: point.x - draggedBy.x, y: point.y - draggedBy.y } : point
      }
      const origin = base(id)
      const dx = (dragged?.action.type === "business" ? fullStep(origin.x, position.x) : onGrid(position.x)) - origin.x
      const dy = (dragged?.action.type === "business" ? fullStep(origin.y, position.y) : onGrid(position.y)) - origin.y
      const box = (nodeId: string, shiftX: number, shiftY: number) => {
        const node = layout.laid.nodes.find((item) => item.id === nodeId)
        const point = base(nodeId)
        const moved = moving.has(nodeId)
        return {
          x: point.x + (moved ? shiftX : 0),
          y: point.y + (moved ? shiftY : 0),
          w: setupCardWidth,
          h: cardHeight(node),
        }
      }
      const free = (shiftX: number, shiftY: number) => {
        const others = layout.laid.nodes.filter((node) => !moving.has(node.id) && !passing.has(node.id))
        return [...moving].every((nodeId) => others.every((other) => !collides(box(nodeId, shiftX, shiftY), box(other.id, 0, 0))))
      }
      const step = [[dx, dy], [dx, 0], [0, dy]].find(([shiftX, shiftY]) => (shiftX !== 0 || shiftY !== 0) && free(shiftX, shiftY))
      if (!step) {
        if (!fromStart) return current
        const rewound = { ...current }
        for (const nodeId of moving) rewound[nodeId] = base(nodeId)
        return rewound
      }
      const [shiftX, shiftY] = step
      const next = { ...current }
      for (const nodeId of moving) {
        const point = base(nodeId)
        next[nodeId] = { x: point.x + shiftX, y: point.y + shiftY }
      }
      return next
    })
  }, [layout])

  const dropBusiness = useCallback((id: string, position: Point) => {
    if (!layout) return false
    const dragged = layout.laid.nodes.find((node) => node.id === id)
    const start = dragStart.current
    if (!dragged || dragged.action.type !== "business" || !start) return false
    const current = placedRef.current
    const pointOf = (nodeId: string) => current[nodeId] ?? layout.laid.nodes.find((node) => node.id === nodeId)?.position ?? { x: 0, y: 0 }
    const targetId = swapTarget(id, position)
    if (!targetId) return false
    const from = pointOf(id)
    const to = pointOf(targetId)
    const draggedBy = { x: from.x - start.x, y: from.y - start.y }
    const next = { ...current }
    for (const nodeId of descendantIds(id, layout.children)) {
      const point = pointOf(nodeId)
      next[nodeId] = { x: point.x - draggedBy.x + to.x - start.x, y: point.y - draggedBy.y + to.y - start.y }
    }
    for (const nodeId of descendantIds(targetId, layout.children)) {
      const point = pointOf(nodeId)
      next[nodeId] = { x: point.x + start.x - to.x, y: point.y + start.y - to.y }
    }
    setPlaced(next)
    return true
  }, [layout, swapTarget])

  const onNodesChange = useCallback((changes: NodeChangeset<SetupFlowNode>) => {
    for (const change of changes.getByType("position")) {
      if (!change.position || change.dragging === false) continue
      shiftGroup(change.id, change.position, true, false)
    }
  }, [shiftGroup])

  function choose(node: SetupNodeData) {
    if (skipClick.current) return
    setSelectedId(node.nodeId)
    if (node.disabled) return
    if (node.action.type === "company") {
      const entry = menuFor(node, data).find((item) => !item.disabled)
      if (entry) setDialog(entry.action)
      return
    }
    if (node.action.type === "register") return
    if (node.action.type === "location") {
      const locationId = node.action.id
      const location = data?.locations.find((row) => row.id === locationId)
      if (location?.kind === "warehouse" && location.parentStoreId) return
    }
    if (opensDialog(node.action)) setDialog(node.action)
  }

  function openAction(action: SetupAction) {
    if (opensDialog(action)) setDialog(action)
  }

  return (
    <div className={embedded ? "flex h-full min-h-0 flex-col overflow-hidden" : "flex min-h-0 flex-1 flex-col gap-4 overflow-hidden"}>
      {embedded ? null : (
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-xl font-medium tracking-tight">
            {data?.company.name ?? "Operations map"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Build the business from connected steps. Staff is optional, and Business settings keeps the same records.
          </p>
        </div>
        <Button variant="outline" render={<Link href="/app" />}>Portfolio</Button>
      </div>
      )}
      {error ? <p className={embedded ? "px-4 pt-4 text-sm text-destructive" : "text-sm text-destructive"}>{error}</p> : null}
      <div className={embedded ? "relative min-h-0 flex-1 overflow-hidden bg-background" : "relative min-h-0 flex-1 overflow-hidden rounded-xl border bg-background"}>
        {data ? (
          <SetupClickContext.Provider value={choose}>
            <SetupMenuContext.Provider value={{ data, onAction: openAction }}>
            <style>{"@keyframes setup-edge-travel { to { stroke-dashoffset: -28; } } .react-flow__node, .react-flow__node * { pointer-events: all; } .react-flow__node { overflow: visible; } .react-flow__edge-path { stroke: var(--foreground); stroke-width: 1.5px; } .react-flow__edge.drag-line .react-flow__edge-path { stroke-dasharray: 8 6; animation: setup-edge-travel 1.8s linear infinite; } .react-flow__node.swap-preview, .react-flow__node.swap-preview * { pointer-events: none; } .react-flow__node.swap-preview { opacity: 0.4; } .react-flow__node.swap-hidden, .react-flow__node.swap-hidden * { pointer-events: none; } .react-flow__node.swap-hidden { opacity: 0; } .react-flow__edge.swap-preview { opacity: 0.4; }"}</style>
            <ReactFlow
              nodes={graph.nodes}
              edges={graph.edges}
              nodeTypes={setupNodeTypes}
              edgeTypes={setupEdgeTypes}
              nodesDraggable
              nodesConnectable={false}
              elementsSelectable={false}
              onNodesChange={onNodesChange}
              onNodeDragStart={(_event, node) => {
                setBlend(null)
                dragStart.current = { x: node.position.x, y: node.position.y }
                skipClick.current = false
                setDraggingId(node.id)
                setSwapPreview(null)
              }}
              onNodeDrag={(_event, node) => {
                const start = dragStart.current
                if (!start) return
                if (Math.abs(node.position.x - start.x) > 3 || Math.abs(node.position.y - start.y) > 3) skipClick.current = true
                const targetId = swapTarget(node.id, node.position)
                setSwapPreview((current) => {
                  if (!targetId) return current ? null : current
                  if (current?.draggedId === node.id && current.targetId === targetId) return current
                  return { draggedId: node.id, targetId }
                })
              }}
              onNodeDragStop={(_event, node) => {
                setDraggingId(null)
                setSwapPreview(null)
                if (!dropBusiness(node.id, node.position)) shiftGroup(node.id, node.position, false, true)
                window.setTimeout(() => {
                  skipClick.current = false
                }, 0)
              }}
              onPaneClick={() => setSelectedId(null)}
              onMoveEnd={(_event, viewport) => {
                const fitted = fittedView.current
                if (!fitted) return
                const moved =
                  Math.abs(viewport.zoom - fitted.zoom) > 0.02 ||
                  Math.abs(viewport.x - fitted.x) > 4 ||
                  Math.abs(viewport.y - fitted.y) > 4
                setViewMoved(moved)
              }}
              proOptions={{ hideAttribution: true }}
              minZoom={0.4}
              maxZoom={1.5}
            >
              <FitTop
                nodeCount={graph.nodes.length}
                layoutKey={layoutKey}
                resetKey={resetKey}
                fittedView={fittedView}
                onFitted={() => setViewMoved(false)}
              />
              <Background gap={gridSize} offset={-gridSize / 2} color="var(--muted-foreground)" bgColor="transparent" />
              <Controls showInteractive={false} />
            </ReactFlow>
            <Tabs
              value={view}
              onValueChange={(value) => setView(value === "staff" ? "staff" : "operations")}
              className="absolute top-3 left-1/2 z-10 -translate-x-1/2"
            >
              <TabsList>
                <TabsTrigger value="operations">Operations</TabsTrigger>
                <TabsTrigger value="staff">Staff</TabsTrigger>
              </TabsList>
            </Tabs>
            <Button
              type="button"
              variant="outline"
              className={resetOnLeft ? "absolute top-3 left-3 z-10 h-8" : reserveClose ? "absolute top-3 right-14 z-10 h-8" : "absolute top-3 right-3 z-10 h-8"}
              disabled={Object.keys(placed).length === 0 && !viewMoved}
              onClick={() => {
                setPlaced({})
                setResetKey((key) => key + 1)
              }}
            >
              Reset
            </Button>
            </SetupMenuContext.Provider>
          </SetupClickContext.Provider>
        ) : error ? null : (
          <Skeleton className="h-full rounded-none" />
        )}
      </div>
      {data && dialog && opensDialog(dialog) ? (
        <SetupDialog
          action={dialog}
          data={data}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null)
            await load()
          }}
          onReload={load}
        />
      ) : null}
    </div>
  )
}
