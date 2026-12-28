"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import type { ColumnDef } from "@tanstack/react-table"
import { Copy, Download, Ellipsis, Printer } from "lucide-react"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { DatePicker } from "@/components/date-picker"
import { BillInvoice, BillSheet, type BillLineView, type BillPaymentView, type BillSheetBill } from "@/components/pos/bill-sheet"
import { PosScreen } from "@/components/pos/pos-screen"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { TableSkeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "@/components/ui/sonner"
import { money } from "@/lib/flow/format"
import { dayInZone, formatInZone } from "@/lib/zoned-time"
import { addressLine, defaultThermalOptions, parseThermalOptions, paymentLabel, printDocument, printReceiptNow, saleReceipt, type ThermalOptions } from "@/lib/print/receipt"
import { callRpc } from "@/lib/flow/rpc"
import { parseImeis } from "@/lib/imei"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type BillRow = {
  id: string
  number: string
  customer_id: string | null
  order_id: string | null
  status: string
  subtotal: number
  discount: number
  tax: number
  total: number
  created_at: string
  issued_at: string | null
  updated_at: string
}
type OrderLine = { id: string; order_id: string; description: string; quantity: number; unit_price: number }
type OrderMeta = { id: string; register_session_id: string | null; status: string }
type LineRow = { bill_id: string; description: string }
type PaymentRow = { id: string; bill_id: string | null; method: string; status: string; amount: number; tendered: number | null; created_at: string }
type Customer = { id: string; name: string; phone: string | null; credit_limit: number }

function stamp(value: string | null, timeZone: string) {
  return formatInZone(value, timeZone, {
    month: "numeric",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }, "en-US")
}

export function PosBills({ businessKey }: { businessKey: string }) {
  return (
    <PosScreen businessKey={businessKey} title="Bill History" description="Finalized sales transactions.">
      {({ business, supabase }) => <Bills business={business} supabase={supabase} />}
    </PosScreen>
  )
}

function Bills({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const searchParams = useSearchParams()
  const linkedBill = searchParams.get("bill")
  const openedLink = useRef<string | null>(null)
  const [bills, setBills] = useState<BillRow[]>([])
  const [lines, setLines] = useState<LineRow[]>([])
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [query, setQuery] = useState("")
  const [customerId, setCustomerId] = useState("all")
  const [date, setDate] = useState<Date | undefined>()
  const [applied, setApplied] = useState({ query: "", customerId: "all", day: "" })
  const [loading, setLoading] = useState(true)
  const [orders, setOrders] = useState<OrderMeta[]>([])
  const [sessions, setSessions] = useState<{ id: string; status: string }[]>([])
  const [detailBill, setDetailBill] = useState<BillRow | null>(null)
  const [detailLines, setDetailLines] = useState<BillLineView[]>([])
  const [detailPlace, setDetailPlace] = useState("")
  const [detailRegister, setDetailRegister] = useState("")
  const [detailCashier, setDetailCashier] = useState("")
  const [detailCredit, setDetailCredit] = useState<number | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [printBillId, setPrintBillId] = useState<string | null>(null)
  const [printContext, setPrintContext] = useState<{ options: ThermalOptions; address: string; cashier: string }>({
    options: defaultThermalOptions,
    address: "",
    cashier: "",
  })
  const [returning, setReturning] = useState<BillRow | null>(null)
  const [returnLines, setReturnLines] = useState<{ id: string; description: string; quantity: number; unitPrice: number; qty: string; imeis: string[]; imeiText: string }[]>([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const billRes = await supabase
      .from("bills")
      .select("id, number, customer_id, order_id, status, subtotal, discount, tax, total, created_at, issued_at, updated_at")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })
      .limit(250)
    if (billRes.error) {
      toast.error(billRes.error.message)
      setLoading(false)
      return
    }
    const billRows = (billRes.data ?? []) as BillRow[]
    const billIds = billRows.map((row) => row.id)
    const orderIds = [...new Set(billRows.map((row) => row.order_id).filter((id): id is string => Boolean(id)))]
    const [orderRes, lineRes, paymentRes, customerRes] = await Promise.all([
      orderIds.length
        ? supabase.from("orders").select("id, register_session_id, status").eq("business_id", business.id).in("id", orderIds)
        : Promise.resolve({ data: [], error: null }),
      billIds.length
        ? supabase.from("bill_lines").select("bill_id, description").eq("business_id", business.id).in("bill_id", billIds)
        : Promise.resolve({ data: [], error: null }),
      billIds.length
        ? supabase.from("payments").select("id, bill_id, method, status, amount, tendered, created_at").eq("business_id", business.id).in("bill_id", billIds)
        : Promise.resolve({ data: [], error: null }),
      supabase.from("customers").select("id, name, phone, credit_limit").eq("business_id", business.id).order("name").limit(200),
    ])
    if (orderRes.error) toast.error(orderRes.error.message)
    const orderRows = (orderRes.data ?? []) as OrderMeta[]
    const sessionIds = [...new Set(orderRows.map((row) => row.register_session_id).filter((id): id is string => Boolean(id)))]
    const sessionRes = sessionIds.length
      ? await supabase.from("register_sessions").select("id, status").eq("business_id", business.id).in("id", sessionIds)
      : { data: [], error: null }
    if (sessionRes.error) toast.error(sessionRes.error.message)
    setOrders(orderRows)
    setSessions(sessionRes.data ?? [])
    const error = lineRes.error || paymentRes.error || customerRes.error
    if (error) toast.error(error.message)
    setBills(billRows)
    setLines((lineRes.data ?? []) as LineRow[])
    setPayments((paymentRes.data ?? []) as PaymentRow[])
    setCustomers((customerRes.data ?? []) as Customer[])
    setLoading(false)
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const user = await supabase.auth.getUser()
      const profileId = user.data.user?.id
      const [templateRes, settingsRes, profileRes] = await Promise.all([
        supabase.from("print_templates").select("options").eq("business_id", business.id).eq("kind", "thermal").maybeSingle(),
        supabase.from("business_settings").select("address").eq("business_id", business.id).maybeSingle(),
        profileId
          ? supabase.from("profiles").select("display_name").eq("id", profileId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ])
      if (cancelled) return
      setPrintContext({
        options: templateRes.error ? defaultThermalOptions : parseThermalOptions(templateRes.data?.options),
        address: settingsRes.error ? "" : addressLine(settingsRes.data?.address),
        cashier: profileRes.error ? "" : profileRes.data?.display_name ?? "",
      })
    })()
    return () => {
      cancelled = true
    }
  }, [business.id, supabase])

  const customerItems = { all: "All customers", ...Object.fromEntries(customers.map((customer) => [customer.id, customer.name])) }
  const customerMap = useMemo(() => new Map(customers.map((customer) => [customer.id, customer.name])), [customers])
  const lineMap = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const line of lines) map.set(line.bill_id, [...(map.get(line.bill_id) ?? []), line.description])
    return map
  }, [lines])
  const methodMap = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const payment of payments) {
      if (!payment.bill_id || payment.status === "failed") continue
      const label = payment.method === "on_account" ? "Credit" : payment.method.replaceAll("_", " ")
      const current = map.get(payment.bill_id) ?? []
      if (!current.includes(label)) map.set(payment.bill_id, [...current, label])
    }
    return map
  }, [payments])

  const visible = bills.filter((bill) => {
    if (applied.customerId !== "all" && bill.customer_id !== applied.customerId) return false
    if (applied.day && dayInZone(bill.issued_at ?? bill.created_at, business.timezone) !== applied.day) return false
    const needle = applied.query.trim().toLowerCase()
    if (!needle) return true
    const customer = bill.customer_id ? customerMap.get(bill.customer_id) ?? "" : ""
    const items = (lineMap.get(bill.id) ?? []).join(" ")
    return [bill.number, customer, items].join(" ").toLowerCase().includes(needle)
  })
  const orderMap = useMemo(() => new Map(orders.map((order) => [order.id, order])), [orders])
  const sessionMap = useMemo(() => new Map(sessions.map((session) => [session.id, session.status])), [sessions])

  function sessionOpen(bill: BillRow) {
    const order = bill.order_id ? orderMap.get(bill.order_id) : undefined
    if (!order?.register_session_id) return false
    return sessionMap.get(order.register_session_id) === "open"
  }

  const loadDetail = useCallback(async (bill: BillRow) => {
    setDetailBill(bill)
    setDetailLoading(true)
    setDetailCredit(null)
    const customer = bill.customer_id ? customers.find((row) => row.id === bill.customer_id) : undefined
    const [lineRes, orderLineRes, orderRes, creditRes] = await Promise.all([
      supabase
        .from("bill_lines")
        .select("id, description, quantity, unit_price, line_total")
        .eq("business_id", business.id)
        .eq("bill_id", bill.id),
      bill.order_id
        ? supabase
            .from("order_lines")
            .select("id, description, quantity, unit_price, unit_cost, line_total, product_id")
            .eq("business_id", business.id)
            .eq("order_id", bill.order_id)
        : Promise.resolve({ data: [] as { id: string; description: string; quantity: number; unit_price: number; unit_cost: number; line_total: number; product_id: string | null }[], error: null }),
      bill.order_id
        ? supabase.from("orders").select("id, location_id, register_id, created_by").eq("business_id", business.id).eq("id", bill.order_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      customer
        ? callRpc<{ customer_id: string; outstanding: number | string }[]>(supabase, "customer_credit_balances", {
            p_business_id: business.id,
          }).catch(() => [] as { customer_id: string; outstanding: number | string }[])
        : Promise.resolve([] as { customer_id: string; outstanding: number | string }[]),
    ])
    if (lineRes.error) toast.error(lineRes.error.message)
    if (orderLineRes.error) toast.error(orderLineRes.error.message)
    if (orderRes.error) toast.error(orderRes.error.message)
    const order = orderRes.data
    const saleLines = orderLineRes.data ?? []
    const productIds = [...new Set(saleLines.map((line) => line.product_id).filter((id): id is string => Boolean(id)))]
    const [locationRes, registerRes, profileRes, productRes] = await Promise.all([
      order?.location_id
        ? supabase.from("locations").select("id, name").eq("business_id", business.id).eq("id", order.location_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      order?.register_id
        ? supabase.from("registers").select("id, name").eq("business_id", business.id).eq("id", order.register_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      order?.created_by
        ? supabase.from("profiles").select("display_name").eq("id", order.created_by).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      productIds.length
        ? supabase.from("products").select("id, sku").eq("business_id", business.id).in("id", productIds)
        : Promise.resolve({ data: [] as { id: string; sku: string }[], error: null }),
    ])
    if (locationRes.error) toast.error(locationRes.error.message)
    if (registerRes.error) toast.error(registerRes.error.message)
    if (productRes.error) toast.error(productRes.error.message)
    const codes = new Map((productRes.data ?? []).map((product) => [product.id, product.sku]))
    const priced = saleLines.length
      ? saleLines.map((line) => ({
          id: line.id,
          description: line.description,
          code: line.product_id ? codes.get(line.product_id) ?? "" : "",
          quantity: Number(line.quantity),
          unitPrice: Number(line.unit_price),
          unitCost: Number(line.unit_cost),
          total: Number(line.line_total),
        }))
      : (lineRes.data ?? []).map((line) => ({
          id: line.id,
          description: line.description,
          code: "",
          quantity: Number(line.quantity),
          unitPrice: Number(line.unit_price),
          unitCost: 0,
          total: Number(line.line_total),
        }))
    const subtotal = Number(bill.subtotal)
    const tax = Number(bill.tax)
    let taxUsed = 0
    const nextLines = priced.map((line, index) => {
      const lineTax =
        subtotal <= 0 || tax <= 0
          ? 0
          : index === priced.length - 1
            ? Math.round((tax - taxUsed) * 100) / 100
            : Math.round((line.total / subtotal) * tax * 100) / 100
      taxUsed += lineTax
      return { ...line, lineTax }
    })
    const place = locationRes.data?.name ?? ""
    const registerName = registerRes.data?.name ?? ""
    const cashier = profileRes.data?.display_name || printContext.cashier
    setDetailLines(nextLines)
    setDetailPlace(place)
    setDetailRegister(registerName)
    setDetailCashier(cashier)
    const owed = creditRes.find((row) => row.customer_id === bill.customer_id)
    setDetailCredit(owed ? Number(owed.outstanding) || 0 : null)
    setDetailLoading(false)
    return { lines: nextLines, place, registerName, cashier }
  }, [business.id, customers, printContext.cashier, supabase])

  useEffect(() => {
    if (!linkedBill || loading || openedLink.current === linkedBill) return
    const bill = bills.find((row) => row.id === linkedBill)
    if (!bill) return
    openedLink.current = linkedBill
    void loadDetail(bill)
  }, [bills, linkedBill, loadDetail, loading])

  useEffect(() => {
    if (!printBillId || detailBill?.id !== printBillId || detailLoading) return
    setPrintBillId(null)
    printDocument("a4")
  }, [detailBill?.id, detailLoading, printBillId])

  async function openReturn(bill: BillRow) {
    if (!bill.order_id) return
    const lineRes = await supabase
      .from("order_lines")
      .select("id, order_id, description, quantity, unit_price")
      .eq("business_id", business.id)
      .eq("order_id", bill.order_id)
    if (lineRes.error) {
      toast.error(lineRes.error.message)
      return
    }
    const lineIds = (lineRes.data ?? []).map((line) => line.id)
    const imeiRes = lineIds.length
      ? await supabase.from("product_imeis").select("order_line_id, imei").eq("business_id", business.id).eq("status", "sold").in("order_line_id", lineIds)
      : { data: [], error: null }
    if (imeiRes.error) {
      toast.error(imeiRes.error.message)
      return
    }
    setReturning(bill)
    setReturnLines(
      ((lineRes.data ?? []) as OrderLine[]).map((line) => ({
        id: line.id,
        description: line.description,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unit_price),
        qty: "",
        imeis: (imeiRes.data ?? []).filter((unit) => unit.order_line_id === line.id && unit.imei).map((unit) => unit.imei as string),
        imeiText: "",
      })),
    )
  }

  async function submitReturn() {
    if (!returning) return
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.error("Reconnect before refunding a bill.")
      return
    }
    const lines = returnLines
      .map((line) => {
        const imeis = line.imeis.length ? parseImeis(line.imeiText) : []
        return {
          order_line_id: line.id,
          quantity: line.imeis.length ? imeis.length : Number(line.qty),
          ...(imeis.length ? { imeis } : {}),
        }
      })
      .filter((line) => line.quantity > 0)
    if (lines.length === 0) {
      toast.error("Enter a quantity to return.")
      return
    }
    if (returnLines.some((line) => line.imeis.length > 0 && parseImeis(line.imeiText).some((imei) => !line.imeis.includes(imei)))) {
      toast.error("Return the IMEI that was sold on this bill.")
      return
    }
    setBusy(true)
    try {
      const result = await callRpc<{ number: string; amount: number }>(supabase, "return_pos_sale", {
        p_business_id: business.id,
        p_bill_id: returning.id,
        p_lines: lines,
      })
      toast.success(`Return ${result.number} refunded ${money(Number(result.amount), business.currency)}.`)
      setReturning(null)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not return the bill")
    } finally {
      setBusy(false)
    }
  }

  function billPayments(billId: string): BillPaymentView[] {
    return payments
      .filter((row) => row.bill_id === billId)
      .map((row) => ({
        id: row.id,
        method: row.method,
        amount: Number(row.amount),
        createdAt: row.created_at,
        status: row.status,
      }))
  }

  function sheetBill(bill: BillRow): BillSheetBill {
    return {
      id: bill.id,
      number: bill.number,
      status: bill.status,
      subtotal: Number(bill.subtotal),
      discount: Number(bill.discount),
      tax: Number(bill.tax),
      total: Number(bill.total),
      createdAt: bill.created_at,
      issuedAt: bill.issued_at,
      updatedAt: bill.updated_at,
    }
  }

  async function printThermal(bill: BillRow) {
    const loaded = await loadDetail(bill)
    const customer = bill.customer_id ? customers.find((row) => row.id === bill.customer_id) : undefined
    const slip = saleReceipt({
      businessName: business.name,
      address: printContext.address,
      cashier: loaded.cashier || printContext.cashier,
      register: loaded.registerName,
      customer: customer?.name ?? "Walk-in",
      customerPhone: customer?.phone ?? "",
      billNumber: bill.number,
      currency: business.currency,
      timeZone: business.timezone,
      lines: loaded.lines.map((line) => ({
        name: line.description,
        code: "",
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        amount: line.total,
      })),
      subtotal: Number(bill.subtotal),
      discount: Number(bill.discount),
      tax: Number(bill.tax),
      total: Number(bill.total),
      payment: billPayments(bill.id)
        .filter((row) => row.status !== "failed")
        .map((row) => paymentLabel(row.method))
        .join(", "),
      tendered: null,
      change: null,
      tenders: billPayments(bill.id)
        .filter((row) => row.status !== "failed")
        .map((row) => ({ method: row.method, amount: row.amount, tendered: null })),
      options: printContext.options,
    })
    slip.soldAt = bill.issued_at ?? bill.created_at
    try {
      await printReceiptNow(slip)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't reach the printer.")
    }
  }

  async function copyLink(bill: BillRow) {
    const url = `${window.location.origin}/app/${business.slug}/pos/bills?bill=${bill.id}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("E-bill link copied.")
    } catch {
      toast.error("Couldn't copy the e-bill link.")
    }
  }

  const columns = useMemo<ColumnDef<DataTableFeatures, BillRow>[]>(
    () => [
      { accessorKey: "number", meta: { className: "px-1 sm:px-2" }, header: ({ column }) => <DataTableColumnHeader column={column} title="Bill ID" />, cell: ({ row }) => <span className="font-medium">{row.original.number}</span> },
      { id: "customer", meta: { className: "px-1 sm:px-2" }, header: "Customer", accessorFn: (row) => (row.customer_id ? customerMap.get(row.customer_id) ?? "Customer" : "Walk-in") },
      {
        id: "items",
        header: "Items",
        accessorFn: (row) => (lineMap.get(row.id) ?? []).join(", ") || "—",
        meta: { className: "hidden w-full max-w-0 overflow-hidden md:table-cell", cellClassName: "truncate" },
        cell: ({ getValue }) => <span className="block truncate">{getValue<string>()}</span>,
      },
      {
        id: "method",
        header: "Payment method",
        accessorFn: (row) => (methodMap.get(row.id) ?? []).join(", ") || "—",
        meta: { className: "hidden lg:table-cell" },
        cell: ({ getValue }) => <span className="capitalize">{getValue<string>()}</span>,
      },
      { accessorKey: "total", meta: { align: "right", className: "px-1 sm:px-2" }, header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />, cell: ({ row }) => <div className="text-right tabular-nums">{money(Number(row.original.total), business.currency)}</div> },
      {
        id: "when",
        header: "Timestamp",
        accessorFn: (row) => stamp(row.issued_at ?? row.created_at, business.timezone),
        meta: { className: "hidden whitespace-nowrap sm:table-cell" },
      },
      { accessorKey: "status", meta: { className: "px-1 sm:px-2" }, header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        enableHiding: false,
        meta: { className: "px-1 sm:px-2" },
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button type="button" size="sm" variant="outline" className="px-2" onClick={() => void loadDetail(row.original)}>
              Details
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" size="icon-sm" variant="outline" aria-label="Bill actions" />}>
                <Ellipsis />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuItem
                  onClick={() => {
                    setPrintBillId(row.original.id)
                    void loadDetail(row.original)
                  }}
                >
                  <Download />
                  Download PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void printThermal(row.original)}>
                  <Printer />
                  Thermal Print
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void copyLink(row.original)}>
                  <Copy />
                  Copy E-bill Link
                </DropdownMenuItem>
                {row.original.status !== "void" && row.original.order_id && !sessionOpen(row.original) ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => void openReturn(row.original)}>Return</DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ],
    [business.currency, customerMap, lineMap, loadDetail, methodMap, orderMap, sessionMap],
  )

  const activeCustomer = detailBill?.customer_id ? customers.find((row) => row.id === detailBill.customer_id) : undefined

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="w-full min-w-0 sm:w-auto sm:min-w-0 sm:flex-1 sm:basis-48 sm:max-w-xs"
          placeholder="Search bill, customer, or items…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Select value={customerId} items={customerItems} onValueChange={(value) => setCustomerId(value ?? "all")}>
          <SelectTrigger className="w-full min-w-0 sm:w-auto sm:min-w-36 sm:max-w-52 sm:flex-1">
            <SelectValue placeholder="Filter customer" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All customers</SelectItem>
            {customers.map((customer) => (
              <SelectItem key={customer.id} value={customer.id}>
                {customer.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DatePicker value={date} onChange={setDate} placeholder="mm/dd/yyyy" className="w-full min-w-0 sm:w-auto sm:min-w-36 sm:max-w-44 sm:flex-1" />
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setApplied({
              query,
              customerId,
              day: date ? dayInZone(date, business.timezone) : "",
            })
          }
        >
          Apply
        </Button>
        <Button type="button" variant="ghost" className="sm:ml-auto" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
      <Card className="min-w-0">
        <CardContent className="px-0">
          {loading ? (
            <TableSkeleton toolbar={false} />
          ) : visible.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No finalized bills found</EmptyTitle>
                <EmptyDescription>Bills appear here when a quote is converted or a sale is invoiced.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <DataTable columns={columns} data={visible} empty="No finalized bills found" getRowId={(row) => row.id} />
          )}
        </CardContent>
      </Card>
      <BillSheet
        open={detailBill !== null}
        onOpenChange={(open) => {
          if (!open) setDetailBill(null)
        }}
        bill={detailBill ? sheetBill(detailBill) : null}
        loading={detailLoading}
        currency={business.currency}
        timeZone={business.timezone}
        customerName={activeCustomer?.name ?? "Walk-in"}
        customerPhone={activeCustomer?.phone ?? null}
        creditLimit={activeCustomer ? Number(activeCustomer.credit_limit) : null}
        creditOutstanding={detailCredit}
        lines={detailLines}
        payments={detailBill ? billPayments(detailBill.id) : []}
        place={detailPlace}
        registerName={detailRegister}
        cashier={detailCashier}
        onCopyLink={detailBill ? () => void copyLink(detailBill) : undefined}
        onPrintInvoice={
          detailBill
            ? () => {
                setPrintBillId(detailBill.id)
              }
            : undefined
        }
        onThermalPrint={detailBill ? () => void printThermal(detailBill) : undefined}
        onReturn={
          detailBill && detailBill.status !== "void" && detailBill.order_id && !sessionOpen(detailBill)
            ? () => void openReturn(detailBill)
            : undefined
        }
      />
      {detailBill && !detailLoading ? (
        <BillInvoice
          bill={sheetBill(detailBill)}
          currency={business.currency}
          timeZone={business.timezone}
          customerName={activeCustomer?.name ?? "Walk-in"}
          lines={detailLines}
          payments={billPayments(detailBill.id)}
          place={detailPlace}
          registerName={detailRegister}
        />
      ) : null}
      <Dialog open={returning !== null} onOpenChange={(open) => { if (!open) setReturning(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Return {returning?.number}</DialogTitle>
            <DialogDescription>Enter the quantity to return for each line. Stock goes back to the register warehouse.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {returnLines.map((line) => (
              <label key={line.id} className="grid gap-2 text-sm">
                <span className="flex items-center justify-between gap-3">
                  <span>
                    {line.description}
                    <span className="block text-muted-foreground">Sold {line.quantity}</span>
                  </span>
                  {line.imeis.length === 0 ? (
                    <Input
                      className="w-24"
                      type="number"
                      min={0}
                      max={line.quantity}
                      step="1"
                      value={line.qty}
                      onChange={(event) =>
                        setReturnLines((current) => current.map((item) => (item.id === line.id ? { ...item, qty: event.target.value } : item)))
                      }
                    />
                  ) : null}
                </span>
                {line.imeis.length > 0 ? (
                  <Textarea
                    aria-label={`IMEIs to return for ${line.description}`}
                    value={line.imeiText}
                    onChange={(event) => {
                      const value = event.target.value
                      setReturnLines((current) => current.map((item) => (item.id === line.id ? { ...item, imeiText: value } : item)))
                    }}
                    placeholder={`Scan or type one IMEI per line: ${line.imeis.join(", ")}`}
                  />
                ) : null}
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReturning(null)}>Cancel</Button>
            <Button type="button" disabled={busy} onClick={() => void submitReturn()}>
              {busy ? "Returning…" : "Refund"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
