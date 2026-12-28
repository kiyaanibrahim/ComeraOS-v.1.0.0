import { isRetailIndustry } from "@/lib/industries"
import { attachedWarehouse, channelLabel, sells, type FlowItem, type FlowStaffRow, type SetupAction, type SetupData } from "@/components/setup/model"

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

function storeNode(data: SetupData, location: SetupData["locations"][number]): FlowItem {
  const children: FlowItem[] = []
  const warehouse = attachedWarehouse(data.locations, location.id)
  if (location.isActive && warehouse) {
    children.push(
      compact({
        id: `location-${warehouse.id}`,
        title: "Inventory",
        subtitle: "Inventory",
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
        openedAt: register.openedAt,
      }),
    )
  }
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

function standaloneNode(_data: SetupData, location: SetupData["locations"][number]): FlowItem {
  const role = "Warehouse"
  return item({
    id: `location-${location.id}`,
    title: location.name,
    subtitle: role,
    status: location.isActive ? "active" : "inactive",
    tone: location.isActive ? "flow" : "muted",
    action: { type: "location", id: location.id },
    stack: true,
    children: [],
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
  const electronics = data.electronics.some((row) => row.industryId === industry.id)
  return item({
    id: `industry-${industry.id}`,
    title: industry.name,
    subtitle: retail ? "Industry" : "Placeholder",
    detail: electronics ? "Electronics" : undefined,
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

function staffPerson(data: SetupData, employeeId: string, fallback: string): FlowStaffRow | null {
  const employee = data.employees.find((row) => row.id === employeeId)
  if (!employee) return null
  return { name: employee.name, position: employee.title || fallback }
}

function assignedRows(data: SetupData, node: FlowItem): FlowStaffRow[] {
  const action = node.action
  if (action.type === "company") {
    const people = data.companyAssignments.flatMap((row) => {
      const person = staffPerson(data, row.employeeId, "Full access")
      return person ? [person] : []
    })
    return [{ name: data.ownerName || "Owner", position: "Owner" }, ...people]
  }
  if (action.type === "business") {
    const managers = data.businessAssignments.flatMap((row) => {
      if (row.businessId !== action.id) return []
      const person = staffPerson(data, row.employeeId, "Manager")
      return person ? [person] : []
    })
    if (data.company.kind !== "personal") return managers
    const fullAccess = data.companyAssignments.flatMap((row) => {
      const person = staffPerson(data, row.employeeId, "Full access")
      return person ? [person] : []
    })
    return [{ name: data.ownerName || "Owner", position: "Owner" }, ...fullAccess, ...managers]
  }
  if (action.type === "register") {
    return data.registerAssignments.flatMap((row) => {
      if (row.registerId !== action.id) return []
      const person = staffPerson(data, row.employeeId, "Cashier")
      return person ? [person] : []
    })
  }
  if (action.type === "location") {
    const location = data.locations.find((row) => row.id === action.id)
    if (!location || !sells(location.kind)) return []
    return data.assignments.flatMap((row) => {
      if (row.locationId !== action.id) return []
      const person = staffPerson(data, row.employeeId, "Staff")
      return person ? [person] : []
    })
  }
  return []
}

function expandAssignedStaff(data: SetupData, node: FlowItem) {
  const rows = assignedRows(data, node)
  if (rows.length > 0) node.staffRows = rows
  for (const child of node.children) expandAssignedStaff(data, child)
}

export function companyTree(data: SetupData, expandStaff = false): FlowItem {
  const industries = [...data.industries].sort((a, b) => Number(isRetailIndustry(b.name)) - Number(isRetailIndustry(a.name)) || a.name.localeCompare(b.name))
  const root = item({
    id: "company",
    title: data.company.name,
    subtitle: "Company",
    tone: "neutral",
    action: { type: "company" },
    children: industries.map((industry) => industryNode(data, industry)),
  })
  if (expandStaff) expandAssignedStaff(data, root)
  return root
}

export function companyRoots(data: SetupData, expandStaff = false): FlowItem[] {
  const industries = [...data.industries].sort((a, b) => Number(isRetailIndustry(b.name)) - Number(isRetailIndustry(a.name)) || a.name.localeCompare(b.name))
  if (data.company.kind === "personal") {
    const roots = industries.map((industry) => industryNode(data, industry))
    if (expandStaff) {
      for (const root of roots) expandAssignedStaff(data, root)
    }
    return roots
  }
  return [companyTree(data, expandStaff)]
}

function workplace(data: SetupData, employeeId: string) {
  const names = new Map<string, string>()
  const addLocation = (locationId: string | null) => {
    if (!locationId) return
    const location = data.locations.find((row) => row.id === locationId)
    if (!location) return
    if (sells(location.kind)) {
      names.set(location.id, location.name)
      return
    }
    const store = data.locations.find((row) => row.id === location.parentStoreId)
    if (store) names.set(store.id, store.name)
  }
  for (const assignment of data.assignments) {
    if (assignment.employeeId === employeeId) addLocation(assignment.locationId)
  }
  for (const assignment of data.registerAssignments) {
    if (assignment.employeeId !== employeeId) continue
    const register = data.registers.find((row) => row.id === assignment.registerId)
    addLocation(register?.locationId ?? null)
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b)).join(", ")
}

function staffGroup(data: SetupData, reportsToId: string | null): FlowItem[] {
  return data.employees
    .filter((employee) => employee.reportsToId === reportsToId)
    .map((employee) =>
      item({
        id: `employee-${employee.id}`,
        title: employee.name,
        subtitle: employee.title || "Staff",
        detail: workplace(data, employee.id) || undefined,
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
  detail?: string
  staffRows?: FlowStaffRow[]
  status?: FlowItem["status"]
  tone: FlowItem["tone"]
  disabled?: boolean
  reason?: string
  action: SetupAction
  compact?: boolean
  openedAt?: string | null
  position: { x: number; y: number }
  parentId: string | null
}

export const setupGrid = 20
export const setupStep = 40
export const setupCardWidth = 200
export const setupCardHeight = 80
export const setupAccessHeight = 120
export const setupCompactHeight = 40
/** Space from the card edge to the first line, and from the last line to the card edge. */
export const setupCardInset = 22
const registerBody = 16 + 6 + 20 + 8 + 24

function staffListHeight(count: number) {
  if (count === 0) return 0
  return 80 + count * 28 + (count - 1) * 6
}

export function setupNodeHeight(action: SetupAction, compact?: boolean, subtitle?: string, detail?: string, staffCount = 0) {
  const extra = detail ? 22 : 0
  let base = setupCardHeight
  if (compact) base = subtitle === "Register" ? registerBody + setupCardInset * 2 + 2 : setupCompactHeight // +2 keeps the border from eating the inset
  else if (action.type === "company" || action.type === "business") base = setupAccessHeight
  else if (action.type === "location" && subtitle !== "Inventory" && subtitle !== "Warehouse") base = setupAccessHeight
  if (staffCount === 0) return base + extra
  const expanded = compact ? 74 + staffListHeight(staffCount) : 66 + staffListHeight(staffCount)
  return Math.max(base, expanded) + extra
}

const columnWidth = 280
const rowHeight = 160
const cardWidth = setupCardWidth
const cardHeight = setupCardHeight
const compactWidth = setupCardWidth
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
      detail: node.detail,
      staffRows: node.staffRows,
      status: node.status,
      tone: node.tone,
      disabled: node.disabled,
      reason: node.reason,
      action: node.action,
      compact,
      openedAt: node.openedAt,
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
      let childY = y + setupNodeHeight(node.action, node.compact, node.subtitle, node.detail, node.staffRows?.length ?? 0) + stackGap
      for (const child of node.children) {
        place(child, here, childY, above)
        above = child.id
        childY += setupNodeHeight(child.action, child.compact, child.subtitle, child.detail, child.staffRows?.length ?? 0) + stackGap
      }
      return here
    }
    const rows: number[] = []
    const childY = y + setupNodeHeight(node.action, node.compact, node.subtitle, node.detail, node.staffRows?.length ?? 0) + rowGap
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

export function layoutForest(roots: FlowItem[]) {
  const nodes: LaidOut[] = []
  const edges: { id: string; source: string; target: string; sourceHandle: string; targetHandle: string }[] = []
  let offsetX = 0
  for (const root of roots) {
    const laid = layoutTree(root)
    if (laid.nodes.length === 0) continue
    const minX = Math.min(...laid.nodes.map((node) => node.position.x))
    const maxX = Math.max(...laid.nodes.map((node) => node.position.x))
    const shift = offsetX - minX
    for (const node of laid.nodes) {
      nodes.push({ ...node, position: { ...node.position, x: node.position.x + shift } })
    }
    edges.push(...laid.edges)
    offsetX += maxX - minX + columnWidth
  }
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
