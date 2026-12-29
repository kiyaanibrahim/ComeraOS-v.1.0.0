import type { Json } from "@/lib/supabase/database.types"

export type SalesChannel = "physical" | "online" | "both"

export type Industry = { id: string; name: string }

export type SetupBusiness = {
  id: string
  name: string
  slug: string
  industryId: string | null
  retailCategory: string | null
  mapPosition: number
}

export type Place = {
  id: string
  businessId: string
  name: string
  line: string
}

export type SetupLocation = {
  id: string
  businessId: string
  placeId: string | null
  name: string
  kind: "store" | "warehouse" | "site"
  line: string
  isActive: boolean
  parentStoreId: string | null
  stockWarehouseId: string | null
  warehouseId: string | null
  channel: SalesChannel | null
}

export type SetupRegister = {
  id: string
  businessId: string
  locationId: string
  name: string
  openedAt: string | null
}

export type Employee = {
  id: string
  name: string
  email: string
  phone: string
  title: string
  reportsToId: string | null
}

export type Assignment = {
  employeeId: string
  locationId: string
}

export type RegisterAssignment = {
  employeeId: string
  registerId: string
}

export type CompanyAssignment = {
  employeeId: string
}

export type BusinessAssignment = {
  employeeId: string
  businessId: string
}

export function isCashier(employee: Employee) {
  return employee.title.trim().toLowerCase() === "cashier"
}

export type SetupData = {
  company: { id: string; name: string; kind: "personal" | "company"; ownerId: string; retailCategory: string | null }
  ownerName: string
  isOwner: boolean
  industries: Industry[]
  businesses: SetupBusiness[]
  places: Place[]
  locations: SetupLocation[]
  registers: SetupRegister[]
  employees: Employee[]
  assignments: Assignment[]
  companyAssignments: CompanyAssignment[]
  businessAssignments: BusinessAssignment[]
  registerAssignments: RegisterAssignment[]
  electronics: { businessId: string; name: string; slug: string; industryId: string | null }[]
}

export type SetupAction =
  | { type: "company" }
  | { type: "industry"; id: string }
  | { type: "business"; id: string }
  | { type: "add-business"; industryId: string; side: "left" | "right" }
  | { type: "place"; id: string }
  | { type: "add-place"; businessId: string }
  | { type: "location"; id: string }
  | { type: "add-store"; businessId: string; placeId: string | null }
  | { type: "link-stock"; storeId: string }
  | { type: "add-warehouse"; businessId: string; placeId: string | null; storeId: string | null }
  | { type: "register"; id: string }
  | { type: "add-register"; storeId: string }
  | { type: "assign-staff"; storeId: string }
  | { type: "assign-company" }
  | { type: "assign-business"; businessId: string }
  | { type: "assign-cashier"; registerId: string }
  | { type: "owner" }
  | { type: "employee"; id: string }
  | { type: "add-employee"; reportsToId: string | null; role?: "cashier" }

export type FlowTone = "neutral" | "industry" | "flow" | "action" | "owner" | "staff" | "subordinate" | "muted"

export type FlowStaffRow = {
  name: string
  position: string
}

export type FlowItem = {
  id: string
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
  stack?: boolean
  openedAt?: string | null
  children: FlowItem[]
}

export function addressLine(address: Json): string {
  if (!address || typeof address !== "object" || Array.isArray(address)) return ""
  const line = address.line
  return typeof line === "string" ? line : ""
}

export function asKind(value: string): SetupLocation["kind"] {
  if (value === "warehouse" || value === "site") return value
  return "store"
}

export function asChannel(value: string | null): SalesChannel | null {
  if (value === "physical" || value === "online" || value === "both") return value
  return null
}

export function channelLabel(channel: SalesChannel | null) {
  if (channel === "physical") return "Physical store"
  if (channel === "online") return "Online store"
  if (channel === "both") return "Physical / online store"
  return "Store"
}

export function sells(kind: SetupLocation["kind"]) {
  return kind === "store" || kind === "site"
}

export function attachedWarehouse(locations: SetupLocation[], storeId: string) {
  return locations.find((location) => location.kind === "warehouse" && location.parentStoreId === storeId) ?? null
}

export function resolvedWarehouseId(locations: SetupLocation[], storeId: string) {
  return attachedWarehouse(locations, storeId)?.id ?? locations.find((location) => location.id === storeId)?.stockWarehouseId ?? null
}

export function actionKey(action: SetupAction) {
  return JSON.stringify(action)
}

export function opensDialog(action: SetupAction) {
  return action.type !== "company" && action.type !== "owner"
}
