"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronDown, ChevronRight, ChevronUp, Search, SlidersHorizontal } from "lucide-react"

import { CustomerFormDialog, emptyCustomer, type CustomerDraft } from "@/components/crm/customer-form"
import { CustomerPanel } from "@/components/crm/customer-profile"
import { toast } from "@/components/ui/sonner"
import { Button } from "@/components/ui/button"
import { TableSkeleton } from "@/components/ui/skeleton"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  blankText,
  lifetimeValue,
  type CustomerRecord,
  type OrderRecord,
  type PaymentRecord,
} from "@/lib/crm/lifetime"
import { money } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import { useBusiness } from "@/lib/flow/use-business"
import { cn } from "@/lib/utils"

const pageSizes = [20, 50, 100]
const pageSizeItems = Object.fromEntries(pageSizes.map((size) => [String(size), String(size)]))

export function CrmDirectory({ businessKey }: { businessKey: string }) {
  const flow = useBusiness(businessKey)

  return (
    <div className="flex flex-col gap-4">
      {!flow.ready ? <TableSkeleton /> : null}
      {flow.ready && flow.error ? <p className="text-sm text-destructive">{flow.error}</p> : null}
      {flow.ready && flow.business ? (
        <Directory
          businessKey={businessKey}
          businessId={flow.business.id}
          currency={flow.business.currency}
          supabase={flow.supabase}
        />
      ) : null}
    </div>
  )
}

function Directory({
  businessKey,
  businessId,
  currency,
  supabase,
}: {
  businessKey: string
  businessId: string
  currency: string
  supabase: ReturnType<typeof useBusiness>["supabase"]
}) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([])
  const [orders, setOrders] = useState<OrderRecord[]>([])
  const [payments, setPayments] = useState<PaymentRecord[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [owed, setOwed] = useState<Record<string, number>>({})
  const [defaultLimit, setDefaultLimit] = useState(0)
  const [maxLimit, setMaxLimit] = useState(0)
  const [draft, setDraft] = useState<CustomerDraft | null>(null)
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [nameSort, setNameSort] = useState<"asc" | "desc">("asc")
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all")
  const [onlyOutstanding, setOnlyOutstanding] = useState(false)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const selectedId = searchParams.get("customer")

  function openCustomer(id: string) {
    const next = new URLSearchParams(searchParams.toString())
    next.set("customer", id)
    router.push(`${pathname}?${next.toString()}`)
  }

  function closeCustomer() {
    const next = new URLSearchParams(searchParams.toString())
    next.delete("customer")
    const query = next.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  const load = useCallback(async () => {
    setLoading(true)
    const [customerRes, orderRes, settingsRes, balances] = await Promise.all([
      supabase
        .from("customers")
        .select("id, name, email, phone, notes, status, address, customer_type, credit_limit, created_at, updated_at")
        .eq("business_id", businessId)
        .order("name")
        .limit(1000),
      supabase
        .from("orders")
        .select("id, customer_id, number, status, source, total, notes, created_at")
        .eq("business_id", businessId)
        .not("customer_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(2000),
      supabase
        .from("business_settings")
        .select("default_credit_limit, max_credit_limit")
        .eq("business_id", businessId)
        .maybeSingle(),
      callRpc<{ customer_id: string; outstanding: number | string }[]>(supabase, "customer_credit_balances", {
        p_business_id: businessId,
      }).catch(() => [] as { customer_id: string; outstanding: number | string }[]),
    ])
    const firstError = customerRes.error || orderRes.error || settingsRes.error
    if (firstError) {
      toast.error(firstError.message)
      setLoading(false)
      return
    }
    const customerRows = (customerRes.data ?? []) as CustomerRecord[]
    const orderRows = (orderRes.data ?? []) as OrderRecord[]
    const orderIds = orderRows.map((order) => order.id)
    const paymentRes = orderIds.length
      ? await supabase
          .from("payments")
          .select("id, order_id, bill_id, amount, status, method, created_at")
          .eq("business_id", businessId)
          .in("order_id", orderIds)
      : { data: [], error: null }
    if (paymentRes.error) toast.error(paymentRes.error.message)
    setCustomers(customerRows)
    setOrders(orderRows)
    setPayments((paymentRes.data ?? []) as PaymentRecord[])
    setDefaultLimit(Number(settingsRes.data?.default_credit_limit ?? 0))
    setMaxLimit(Number(settingsRes.data?.max_credit_limit ?? 0))
    setOwed(Object.fromEntries(balances.map((row) => [row.customer_id, Number(row.outstanding) || 0])))
    setLoading(false)
  }, [businessId, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const ordersByCustomer = useMemo(() => {
    const map = new Map<string, OrderRecord[]>()
    for (const order of orders) {
      if (!order.customer_id) continue
      map.set(order.customer_id, [...(map.get(order.customer_id) ?? []), order])
    }
    return map
  }, [orders])

  const paymentsByOrder = useMemo(() => {
    const map = new Map<string, PaymentRecord[]>()
    for (const payment of payments) {
      if (!payment.order_id) continue
      map.set(payment.order_id, [...(map.get(payment.order_id) ?? []), payment])
    }
    return map
  }, [payments])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return customers.filter((customer) => {
      if (status !== "all" && customer.status !== status) return false
      if (onlyOutstanding && (owed[customer.id] ?? 0) <= 0) return false
      if (!needle) return true
      return [customer.name, customer.phone, customer.email].filter(Boolean).join(" ").toLowerCase().includes(needle)
    })
  }, [customers, onlyOutstanding, owed, query, status])

  const sorted = useMemo(() => {
    const direction = nameSort === "asc" ? 1 : -1
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name) * direction)
  }, [filtered, nameSort])

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const pageStart = currentPage * pageSize
  const pageRows = sorted.slice(pageStart, pageStart + pageSize)
  const rangeStart = sorted.length === 0 ? 0 : pageStart + 1
  const rangeEnd = Math.min(pageStart + pageSize, sorted.length)
  const filtersOn = status !== "all" || onlyOutstanding

  function openNew() {
    setFormError(null)
    setDraft(emptyCustomer(String(defaultLimit)))
  }

  async function save(next: CustomerDraft) {
    setPending(true)
    setFormError(null)
    const payload = {
      name: next.name.trim(),
      customer_type: next.customer_type,
      phone: blankText(next.phone),
      email: blankText(next.email),
      address: blankText(next.address),
      notes: blankText(next.notes),
      credit_limit: Number(next.credit_limit) || 0,
      status: next.status,
    }
    const result = next.id
      ? await supabase.from("customers").update(payload).eq("id", next.id).eq("business_id", businessId)
      : await supabase.from("customers").insert({ ...payload, business_id: businessId })
    setPending(false)
    if (result.error) {
      setFormError(result.error.message)
      toast.error(result.error.message)
      return
    }
    setDraft(null)
    toast.success(next.id ? "Customer updated." : "Customer added.")
    await load()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-xl font-medium tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">Everyone you sell to, with their credit and loyalty.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" onClick={openNew}>
            New customer
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
              More
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem render={<Link href={`/app/${businessKey}/settings/credit`} />}>
                Credit settings
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Enter Name, Mobile number or Email"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(0)
            }}
          />
        </div>
        <Popover>
          <PopoverTrigger render={<Button type="button" variant="outline" />}>
            <SlidersHorizontal />
            Filter
            {filtersOn ? <span className="size-1.5 rounded-full bg-primary" /> : null}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-56">
            <p className="px-1 text-xs font-medium text-muted-foreground">Status</p>
            <div className="flex flex-col gap-1">
              {(
                [
                  ["all", "All customers"],
                  ["active", "Active"],
                  ["inactive", "Inactive"],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  variant={status === value ? "secondary" : "ghost"}
                  className="justify-start"
                  onClick={() => {
                    setStatus(value)
                    setPage(0)
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              variant={onlyOutstanding ? "secondary" : "ghost"}
              className="justify-start"
              onClick={() => {
                setOnlyOutstanding((current) => !current)
                setPage(0)
              }}
            >
              Outstanding only
            </Button>
          </PopoverContent>
        </Popover>
      </div>

      {loading ? <TableSkeleton toolbar={false} /> : null}
      {!loading && sorted.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{customers.length === 0 ? "No customers yet" : "No matching customers"}</EmptyTitle>
            <EmptyDescription>
              {customers.length === 0
                ? "Add a customer to start a lifetime record."
                : "Try a different name, mobile number, or email."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
      {!loading && sorted.length > 0 ? (
        <div className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1"
                    onClick={() => setNameSort((current) => (current === "asc" ? "desc" : "asc"))}
                  >
                    Name
                    {nameSort === "asc" ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                  </button>
                </TableHead>
                <TableHead>Mobile</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
                <TableHead>Credit</TableHead>
                <TableHead className="text-right">Total spent</TableHead>
                <TableHead>Loyalty</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.map((customer) => {
                const customerOrders = ordersByCustomer.get(customer.id) ?? []
                const customerPayments = customerOrders.flatMap((order) => paymentsByOrder.get(order.id) ?? [])
                const spent = lifetimeValue(customerOrders, customerPayments)
                const balance = owed[customer.id] ?? 0
                const statement = balance === 0 ? 0 : -balance
                const letter = customer.name.trim().charAt(0).toUpperCase() || "?"
                return (
                  <TableRow key={customer.id}>
                    <TableCell>
                      <button type="button" className="flex items-center gap-3 text-left" onClick={() => openCustomer(customer.id)}>
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
                          {letter}
                        </span>
                        <span className="font-medium">{customer.name}</span>
                      </button>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{customer.phone || "—"}</TableCell>
                    <TableCell
                      className={cn(
                        "text-right tabular-nums",
                        balance > 0 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {money(statement, currency)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">Limit {money(Number(customer.credit_limit ?? 0), currency)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(spent, currency)}</TableCell>
                    <TableCell className="text-muted-foreground">—</TableCell>
                    <TableCell className="text-right">
                      <button
                        type="button"
                        aria-label={`Open ${customer.name}`}
                        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                        onClick={() => openCustomer(customer.id)}
                      >
                        <ChevronRight className="size-4" />
                      </button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <div className="flex flex-col gap-3 border-t px-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              {rangeStart}–{rangeEnd} of {sorted.length}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <PageNumbers page={currentPage} pageCount={pageCount} onPage={setPage} />
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Rows</span>
                <Select
                  value={String(pageSize)}
                  items={pageSizeItems}
                  onValueChange={(value) => {
                    if (!value) return
                    setPageSize(Number(value))
                    setPage(0)
                  }}
                >
                  <SelectTrigger size="sm" className="w-16">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {pageSizes.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <CustomerPanel
        businessKey={businessKey}
        customerId={selectedId}
        open={Boolean(selectedId)}
        onOpenChange={(next) => {
          if (!next) closeCustomer()
        }}
        onUpdated={() => void load()}
      />
      <CustomerFormDialog
        open={draft !== null}
        draft={draft ?? emptyCustomer(String(defaultLimit))}
        pending={pending}
        error={formError}
        creditNote={
          maxLimit > 0
            ? `New customers start at ${money(defaultLimit, currency)}. The business maximum is ${money(maxLimit, currency)}.`
            : `New customers start at ${money(defaultLimit, currency)}. Set 0 to refuse credit.`
        }
        onOpenChange={(open) => {
          if (!open) setDraft(null)
        }}
        onSubmit={(next) => void save(next)}
      />
    </div>
  )
}

function PageNumbers({
  page,
  pageCount,
  onPage,
}: {
  page: number
  pageCount: number
  onPage: (page: number) => void
}) {
  const current = page + 1
  const marks = new Set([1, pageCount, current - 1, current, current + 1])
  const pages = [...marks].filter((value) => value >= 1 && value <= pageCount).sort((a, b) => a - b)
  return (
    <div className="flex items-center gap-1">
      {pages.map((value, index) => {
        const previous = pages[index - 1]
        const gap = previous !== undefined && value - previous > 1
        return (
          <span key={value} className="flex items-center gap-1">
            {gap ? <span className="px-1 text-sm text-muted-foreground">…</span> : null}
            <Button
              type="button"
              size="icon-sm"
              variant={value === current ? "default" : "ghost"}
              aria-label={`Page ${value}`}
              aria-current={value === current ? "page" : undefined}
              onClick={() => onPage(value - 1)}
            >
              {value}
            </Button>
          </span>
        )
      })}
    </div>
  )
}
