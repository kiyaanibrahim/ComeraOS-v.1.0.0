import {
  previewAnalyticsSummary,
  previewHomePayload,
  previewProducts,
  previewRecord,
  previewStoreId,
  previewTables,
  previewUserId,
} from "@/lib/preview/fixtures"

type Row = Record<string, unknown>
type Filter = { column: string; op: "eq" | "neq" | "in" | "gte" | "gt" | "lte" | "lt" | "is" | "not"; value: unknown; extra?: unknown }

function valueAt(row: Row, column: string) {
  if (!column.includes(".")) return row[column]
  return column.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object") return undefined
    return (current as Row)[key]
  }, row)
}

function matches(row: Row, filter: Filter) {
  const current = valueAt(row, filter.column)
  if (filter.op === "eq") return current === filter.value
  if (filter.op === "neq") return current !== filter.value
  if (filter.op === "in") return Array.isArray(filter.value) && filter.value.includes(current)
  if (filter.op === "gte") return String(current ?? "") >= String(filter.value ?? "")
  if (filter.op === "gt") return Number(current) > Number(filter.value)
  if (filter.op === "lte") return String(current ?? "") <= String(filter.value ?? "")
  if (filter.op === "lt") return Number(current) < Number(filter.value)
  if (filter.op === "is") return filter.value === null ? current == null : current === filter.value
  if (filter.op === "not") {
    if (filter.extra === "is" && filter.value === null) return current != null
    return current !== filter.value
  }
  return true
}

function tableRows(table: string) {
  return [...(previewTables[table] ?? [])]
}

class PreviewQuery implements PromiseLike<{ data: Row[] | Row | null; error: null; count: number | null }> {
  private filters: Filter[] = []
  private take: number | null = null
  private one = false
  private write = false
  private wantCount = false

  constructor(private table: string) {}

  select(_columns?: string, options?: { count?: string; head?: boolean }) {
    if (options?.count) this.wantCount = true
    return this
  }
  insert() {
    this.write = true
    return this
  }
  update() {
    this.write = true
    return this
  }
  upsert() {
    this.write = true
    return this
  }
  delete() {
    this.write = true
    return this
  }
  eq(column: string, value: unknown) {
    this.filters.push({ column, op: "eq", value })
    return this
  }
  neq(column: string, value: unknown) {
    this.filters.push({ column, op: "neq", value })
    return this
  }
  in(column: string, value: unknown[]) {
    this.filters.push({ column, op: "in", value })
    return this
  }
  gte(column: string, value: unknown) {
    this.filters.push({ column, op: "gte", value })
    return this
  }
  gt(column: string, value: unknown) {
    this.filters.push({ column, op: "gt", value })
    return this
  }
  lte(column: string, value: unknown) {
    this.filters.push({ column, op: "lte", value })
    return this
  }
  lt(column: string, value: unknown) {
    this.filters.push({ column, op: "lt", value })
    return this
  }
  is(column: string, value: unknown) {
    this.filters.push({ column, op: "is", value })
    return this
  }
  not(column: string, op: string, value: unknown) {
    this.filters.push({ column, op: "not", value, extra: op })
    return this
  }
  order() {
    return this
  }
  limit(count: number) {
    this.take = count
    return this
  }
  range() {
    return this
  }
  maybeSingle() {
    this.one = true
    return this
  }
  single() {
    this.one = true
    return this
  }

  private execute() {
    if (this.write) return { data: this.one ? { id: "preview-write" } : [], error: null, count: 0 }
    let rows = tableRows(this.table).filter((row) => this.filters.every((filter) => matches(row, filter)))
    const count = rows.length
    if (this.take != null) rows = rows.slice(0, this.take)
    return { data: this.one ? (rows[0] ?? null) : rows, error: null, count: this.wantCount ? count : null }
  }

  then<TResult1 = { data: Row[] | Row | null; error: null; count: number | null }, TResult2 = never>(
    onfulfilled?: ((value: { data: Row[] | Row | null; error: null; count: number | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected)
  }
}

function rankedRow(id: string, name: string, quantity: number, sales: number, cost: number) {
  const profit = sales * quantity - cost * quantity
  const revenue = sales * quantity
  return {
    id,
    name,
    quantity,
    sales: revenue,
    cost: cost * quantity,
    profit,
    margin: revenue ? profit / revenue : 0,
    tickets: quantity,
  }
}

function saleLines(args: Record<string, unknown>) {
  const lines = Array.isArray(args.p_lines) ? args.p_lines : []
  return lines.map((line) => {
    const row = line as { product_id?: string; name?: string; quantity?: number; price?: number; unit_price?: number }
    const product = previewProducts.find((item) => item.id === row.product_id)
    return {
      name: row.name ?? product?.name ?? "Item",
      quantity: Number(row.quantity) || 1,
      price: Number(row.price ?? row.unit_price ?? product?.price) || 0,
    }
  })
}

function saleResult(args: Record<string, unknown>) {
  const mapped = saleLines(args)
  const subtotal = mapped.reduce((sum, line) => sum + line.quantity * line.price, 0)
  const discount = Number(args.p_discount) || 0
  const total = Math.max(0, subtotal - discount)
  return {
    id: "preview-sale",
    number: "ORD-PREVIEW",
    bill_number: "INV-PREVIEW",
    lines: mapped,
    subtotal,
    discount,
    tax: 0,
    tax_rate: 0,
    total,
    method: String(args.p_method ?? "card"),
    tendered: Number(args.p_tendered) || total,
    change: 0,
  }
}

function draftResult(args: Record<string, unknown>) {
  const mapped = saleLines(args)
  const subtotal = mapped.reduce((sum, line) => sum + line.quantity * line.price, 0)
  const discount = Number(args.p_discount) || 0
  return {
    id: typeof args.p_order_id === "string" && args.p_order_id ? args.p_order_id : "preview-draft",
    number: "DRF-PREVIEW",
    customer_id: typeof args.p_customer_id === "string" ? args.p_customer_id : null,
    notes: typeof args.p_notes === "string" ? args.p_notes : null,
    discount,
    total: Math.max(0, subtotal - discount),
  }
}

export function createPreviewClient() {
  const query = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") return undefined
        return () => query
      },
    },
  )

  return {
    from(table: string) {
      const builder = new PreviewQuery(table)
      return new Proxy(builder, {
        get(target, prop, receiver) {
          if (prop in target || prop === "then") return Reflect.get(target, prop, receiver)
          return () => receiver
        },
      })
    },
    rpc(name: string, args: Record<string, unknown> = {}) {
      if (name === "complete_pos_sale") return Promise.resolve({ data: saleResult(args), error: null })
      if (name === "save_pos_draft") return Promise.resolve({ data: draftResult(args), error: null })
      if (name === "customer_credit_balances") return Promise.resolve({ data: [], error: null })
      if (name === "home_snapshot") return Promise.resolve({ data: previewHomePayload(), error: null })
      if (name === "analytics_summary") return Promise.resolve({ data: [previewAnalyticsSummary().summary], error: null })
      if (name === "analytics_daily") return Promise.resolve({ data: previewAnalyticsSummary().daily, error: null })
      if (name === "analytics_ranked") {
        const dimension = String(args.p_dimension ?? "product")
        const rows =
          dimension === "product"
            ? previewProducts.map((product, index) => rankedRow(product.id, product.name, index === 0 ? 3 : 1, product.price, product.cost))
            : dimension === "location"
              ? [rankedRow(previewStoreId, "Harbor Counter", 4, 9896.86, 8100)]
              : dimension === "customer"
                ? [rankedRow("88888888-8888-4888-8888-888888888802", "Mariyam Ali", 1, 1886.15, 1662.2)]
                : dimension === "payment"
                  ? [rankedRow("card", "Card", 1, 1886.15, 0), rankedRow("cash", "Cash", 1, 2057.61, 0)]
                  : [rankedRow(dimension, dimension === "category" ? "Phones" : previewRecord.name, 4, 9896.86, 8100)]
        return Promise.resolve({ data: rows, error: null })
      }
      if (name === "analytics_customers") {
        return Promise.resolve({
          data: [{ named_customers: 2, walk_in_tickets: 1, new_customers: 1, returning_customers: 1, avg_ticket: 1971.88 }],
          error: null,
        })
      }
      if (name === "analytics_payment_daily") {
        return Promise.resolve({
          data: previewAnalyticsSummary().daily.map((row) => ({
            day: row.day,
            collected: row.revenue,
            refunded: 0,
            net: row.revenue,
            payments: row.tickets,
          })),
          error: null,
        })
      }
      if (name === "analytics_inventory" || name === "analytics_staff" || name === "analytics_hourly" || name === "analytics_heatmap") {
        return Promise.resolve({ data: [], error: null })
      }
      return Promise.resolve({ data: [], error: null })
    },
    auth: {
      getClaims: async () => ({
        data: { claims: { sub: previewUserId, email: "desk@harbor.example" } },
        error: null,
      }),
      getUser: async () => ({
        data: { user: { id: previewUserId, email: "desk@harbor.example" } },
        error: null,
      }),
      getSession: async () => ({ data: { session: { user: { id: previewUserId } } }, error: null }),
      signOut: async () => ({ error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: "aal1", nextLevel: "aal1" },
          error: null,
        }),
      },
    },
    channel() {
      return {
        on() {
          return this
        },
        subscribe() {
          return this
        },
      }
    },
    removeChannel() {
      return Promise.resolve("ok")
    },
    storage: {
      from() {
        return query
      },
    },
  }
}
