import { isRetailIndustry } from "@/lib/industries"
import { attachedWarehouse, channelLabel, sells, type FlowItem, type SetupAction, type SetupData } from "@/components/setup/model"

export type Focus = {
  industryId: string | null
  businessId: string | null
  placeId: string | null
  storeId: string | null
  reportsToId: string | null
}

const emptyFocus: Focus = {
  industryId: null,
  businessId: null,
  placeId: null,
  storeId: null,
  reportsToId: null,
}

export function focusOf(data: SetupData, action: SetupAction | null): Focus {
  if (!action) return emptyFocus
  const businessOf = (id: string | null) => data.businesses.find((business) => business.id === id) ?? null
  const placeOf = (id: string | null) => data.places.find((place) => place.id === id) ?? null
  const locationOf = (id: string | null) => data.locations.find((location) => location.id === id) ?? null

  switch (action.type) {
    case "industry":
      return { ...emptyFocus, industryId: action.id }
    case "add-industry":
      return emptyFocus
    case "add-business":
      return { ...emptyFocus, industryId: action.industryId }
    case "business": {
      const business = businessOf(action.id)
      return { ...emptyFocus, industryId: business?.industryId ?? null, businessId: action.id }
    }
    case "add-place":
      return { ...emptyFocus, businessId: action.businessId, industryId: businessOf(action.businessId)?.industryId ?? null }
    case "place": {
      const place = placeOf(action.id)
      const business = businessOf(place?.businessId ?? null)
      return { ...emptyFocus, placeId: action.id, businessId: place?.businessId ?? null, industryId: business?.industryId ?? null }
    }
    case "add-store":
    case "add-warehouse": {
      const business = businessOf(action.businessId)
      return {
        ...emptyFocus,
        businessId: action.businessId,
        placeId: action.placeId,
        industryId: business?.industryId ?? null,
        storeId: action.type === "add-warehouse" ? action.storeId : null,
      }
    }
    case "location": {
      const location = locationOf(action.id)
      const business = businessOf(location?.businessId ?? null)
      const storeId = location && sells(location.kind) ? location.id : null
      return {
        ...emptyFocus,
        businessId: location?.businessId ?? null,
        placeId: location?.placeId ?? null,
        industryId: business?.industryId ?? null,
        storeId,
      }
    }
    case "register": {
      const register = data.registers.find((row) => row.id === action.id)
      const location = locationOf(register?.locationId ?? null)
      const business = businessOf(location?.businessId ?? null)
      return {
        ...emptyFocus,
        storeId: location?.id ?? null,
        placeId: location?.placeId ?? null,
        businessId: location?.businessId ?? null,
        industryId: business?.industryId ?? null,
      }
    }
    case "add-register":
    case "assign-staff":
    case "link-stock":
    case "assign-cashier": {
      const storeId = action.type === "assign-cashier"
        ? data.registers.find((row) => row.id === action.registerId)?.locationId ?? null
        : action.storeId
      const location = locationOf(storeId)
      const business = businessOf(location?.businessId ?? null)
      return {
        ...emptyFocus,
        storeId,
        placeId: location?.placeId ?? null,
        businessId: location?.businessId ?? null,
        industryId: business?.industryId ?? null,
      }
    }
    case "employee":
      return { ...emptyFocus, reportsToId: action.id }
    case "add-employee":
      return { ...emptyFocus, reportsToId: action.reportsToId }
    default:
      return emptyFocus
  }
}

function item(partial: Omit<FlowItem, "children"> & { children?: FlowItem[] }): FlowItem {
  return { children: [], ...partial }
}

function compact(partial: Omit<FlowItem, "children" | "compact"> & { children?: FlowItem[] }): FlowItem {
  return item({ ...partial, compact: true })
}

function staffCard(data: SetupData, locationId: string, extraLocationIds: string[] = []): FlowItem | null {
  const ids = new Set([locationId, ...extraLocationIds])
  const people = data.assignments.flatMap((assignment) => {
    if (!ids.has(assignment.locationId)) return []
    const employee = data.employees.find((row) => row.id === assignment.employeeId)
    return employee ? [employee.name] : []
  })
  const names = [...new Set(people)]
  if (names.length === 0) return null
  return compact({
    id: `staff-${locationId}`,
    title: names.join(", "),
    subtitle: `Staff · ${names.length}`,
    tone: "staff",
    action: { type: "assign-staff", storeId: locationId },
  })
}

function storeNode(data: SetupData, location: SetupData["locations"][number]): FlowItem {
  const children: FlowItem[] = []
  const warehouse = attachedWarehouse(data.locations, location.id)
  if (location.isActive && warehouse) {
    children.push(
      compact({
        id: `location-${warehouse.id}`,
        title: "Warehouse",
        subtitle: "Warehouse",
        tone: "flow",
        action: { type: "location", id: warehouse.id },
      }),
    )
  }
  const register = data.registers.find((row) => row.locationId === location.id) ?? null
  if (location.isActive && register) {
    children.push(
      compact({
        id: `register-${register.id}`,
        title: "Location",
        subtitle: "Register",
        tone: "flow",
        action: { type: "register", id: register.id },
      }),
    )
  }
  const staff = staffCard(data, location.id, warehouse ? [warehouse.id] : [])
  if (staff) children.push(staff)
  const role = channelLabel(location.channel)
  return item({
    id: `location-${location.id}`,
    title: location.name,
    subtitle: role,
    status: location.isActive ? "active" : "inactive",
    tone: location.isActive ? "flow" : "muted",
    action: { type: "location", id: location.id },
    stack: true,
    children,
  })
}

function standaloneNode(data: SetupData, location: SetupData["locations"][number]): FlowItem {
  const staff = staffCard(data, location.id)
  const role = "Standalone location"
  return item({
    id: `location-${location.id}`,
    title: location.name,
    subtitle: role,
    status: location.isActive ? "active" : "inactive",
    tone: location.isActive ? "flow" : "muted",
    action: { type: "location", id: location.id },
    stack: true,
    children: staff ? [staff] : [],
  })
}

function businessNode(data: SetupData, business: SetupData["businesses"][number]): FlowItem {
  const stores = data.locations.filter((location) => location.businessId === business.id && sells(location.kind))
  const standalone = data.locations.filter(
    (location) => location.businessId === business.id && location.kind === "warehouse" && !location.parentStoreId,
  )
  return item({
    id: `business-${business.id}`,
    title: business.name,
    subtitle: "Business",
    tone: "flow",
    action: { type: "business", id: business.id },
    children: [...stores.map((store) => storeNode(data, store)), ...standalone.map((warehouse) => standaloneNode(data, warehouse))],
  })
}

function industryNode(data: SetupData, industry: SetupData["industries"][number]): FlowItem {
  const retail = isRetailIndustry(industry.name)
  return item({
    id: `industry-${industry.id}`,
    title: industry.name,
    subtitle: retail ? "Industry" : "Placeholder",
    tone: "industry",
    action: { type: "industry", id: industry.id },
    children: retail
      ? data.businesses
          .filter((business) => business.industryId === industry.id)
          .sort((a, b) => a.mapPosition - b.mapPosition || a.name.localeCompare(b.name))
          .map((business) => businessNode(data, business))
      : [],
  })
}

export function organizationTree(data: SetupData): FlowItem {
  const industries = [...data.industries].sort((a, b) => Number(isRetailIndustry(b.name)) - Number(isRetailIndustry(a.name)) || a.name.localeCompare(b.name))
  return item({
    id: "organization",
    title: data.organization.name,
    subtitle: "Organization",
    tone: "neutral",
    action: { type: "organization" },
    children: industries.map((industry) => industryNode(data, industry)),
  })
}

function staffGroup(data: SetupData, reportsToId: string | null): FlowItem[] {
  return data.employees
    .filter((employee) => employee.reportsToId === reportsToId)
    .map((employee) =>
      item({
        id: `employee-${employee.id}`,
        title: employee.name,
        subtitle: employee.title || "Staff",
        tone: reportsToId ? "subordinate" : "staff",
        action: { type: "employee", id: employee.id },
        children: staffGroup(data, employee.id),
      }),
    )
}

export function staffTree(data: SetupData): FlowItem {
  return item({
    id: "owner",
    title: data.ownerName || "Owner",
    subtitle: "Owner",
    tone: "owner",
    action: { type: "owner" },
    children: staffGroup(data, null),
  })
}

export type LaidOut = {
  id: string
  title: string
  subtitle?: string
  status?: FlowItem["status"]
  tone: FlowItem["tone"]
  disabled?: boolean
  reason?: string
  action: SetupAction
  compact?: boolean
  position: { x: number; y: number }
  parentId: string | null
}

export const setupGrid = 20
export const setupStep = 40
export const setupCardWidth = 160
export const setupCardHeight = 80
export const setupAccessHeight = 120
export const setupCompactHeight = 40

export function setupNodeHeight(action: SetupAction, compact?: boolean, subtitle?: string) {
  if (compact) return setupCompactHeight
  if (action.type === "organization" || action.type === "business") return setupAccessHeight
  if (action.type === "location" && subtitle !== "Warehouse" && subtitle !== "Standalone location") return setupAccessHeight
  return setupCardHeight
}

const columnWidth = 240
const rowHeight = 160
const cardWidth = setupCardWidth
const cardHeight = setupCardHeight
const compactWidth = setupCardWidth
const compactHeight = setupCompactHeight
const stackGap = setupGrid

export function layoutTree(root: FlowItem) {
  const nodes: LaidOut[] = []
  const edges: { id: string; source: string; target: string; sourceHandle: string; targetHandle: string }[] = []
  let row = 0

  function place(node: FlowItem, column: number, y: number, parentId: string | null) {
    const compact = Boolean(node.compact)
    nodes.push({
      id: node.id,
      title: node.title,
      subtitle: node.subtitle,
      status: node.status,
      tone: node.tone,
      disabled: node.disabled,
      reason: node.reason,
      action: node.action,
      compact,
      position: {
        x: Math.round((column * columnWidth + (compact ? (cardWidth - compactWidth) / 2 : 0)) / setupStep) * setupStep + setupGrid / 2,
        y: Math.round(y / setupGrid) * setupGrid + setupGrid / 2,
      },
      parentId,
    })
    if (parentId) {
      edges.push({
        id: `${parentId}-${node.id}`,
        source: parentId,
        target: node.id,
        sourceHandle: "out",
        targetHandle: "in",
      })
    }
  }

  const rowGap = rowHeight - cardHeight

  function walk(node: FlowItem, y: number, parentId: string | null): number {
    if (node.stack || node.children.length === 0) {
      const here = row
      row += 1
      place(node, here, y, parentId)
      let above = node.id
      let childY = y + setupNodeHeight(node.action, node.compact, node.subtitle) + stackGap
      for (const child of node.children) {
        place(child, here, childY, above)
        above = child.id
        childY += compactHeight + stackGap
      }
      return here
    }
    const rows: number[] = []
    const childY = y + setupNodeHeight(node.action, node.compact, node.subtitle) + rowGap
    node.children.forEach((child, index) => {
      if (node.action.type === "industry" && index > 0) row += cardWidth / columnWidth
      rows.push(walk(child, childY, node.id))
    })
    const center = (rows[0] + rows[rows.length - 1]) / 2
    place(node, center, y, parentId)
    return center
  }

  walk(root, 0, null)
  return { nodes, edges }
}

export function stockLinks(data: SetupData, positions: Map<string, { x: number }>) {
  return data.locations.flatMap((store) => {
    if (!sells(store.kind) || !store.stockWarehouseId) return []
    const warehouse = data.locations.find((row) => row.id === store.stockWarehouseId && row.kind === "warehouse" && !row.parentStoreId)
    if (!warehouse) return []
    const storeX = positions.get(`location-${store.id}`)?.x ?? 0
    const warehouseX = positions.get(`location-${warehouse.id}`)?.x ?? 0
    const storeIsRight = storeX >= warehouseX
    return [
      {
        id: `stock-${store.id}`,
        source: `location-${store.id}`,
        target: `location-${warehouse.id}`,
        sourceHandle: storeIsRight ? "side-out-left" : "side-out",
        targetHandle: storeIsRight ? "side-in-right" : "side-in",
        dashed: true,
      },
    ]
  })
}
