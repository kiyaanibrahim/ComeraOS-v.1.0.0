"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Mail, MapPin, Phone } from "lucide-react"

import { CustomerFormDialog, type CustomerDraft } from "@/components/crm/customer-form"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/sonner"
import { Button } from "@/components/ui/button"
import { FormSkeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  blankText,
  customerTypeLabel,
  lastOrder,
  lifetimeValue,
  lineSummary,
  openDealValue,
  orderStatusLabel,
  paymentMethods,
  stamp,
  type CustomerRecord,
  type DealRecord,
  type OrderLineRecord,
  type OrderRecord,
  type PaymentRecord,
} from "@/lib/crm/lifetime"
import { availableCredit, effectiveCreditLimit, roundMoney } from "@/lib/credit"
import { money } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import { useBusiness } from "@/lib/flow/use-business"

type QuoteRecord = {
  id: string
  number: string
  status: string
  total: number
  created_at: string
}

type QuoteLine = { quotation_id: string; description: string; quantity: number }
type BillRecord = {
  id: string
  number: string
  status: string
  total: number
  created_at: string
}
type BillLine = { bill_id: string; description: string; quantity: number }
type NoteRecord = {
  id: string
  kind: string
  body: string
  occurred_at: string
}

type LedgerRow = {
  id: string
  amount: number
  kind: string
  note: string | null
  created_at: string
}

type TimelineItem = {
  id: string
  at: string
  kind: string
  title: string
  detail: string
}

export function CustomerPanel({
  businessKey,
  customerId,
  open,
  onOpenChange,
  onUpdated,
}: {
  businessKey: string
  customerId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onUpdated?: () => void
}) {
  const flow = useBusiness(businessKey)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[min(42rem,100vw)] max-w-[min(42rem,100vw)] gap-0 overflow-hidden p-0 sm:max-w-[min(42rem,100vw)] data-[side=right]:w-[min(42rem,100vw)] data-[side=right]:sm:max-w-[min(42rem,100vw)]"
      >
        {!flow.ready ? (
          <div className="p-4">
            <FormSkeleton sections={2} />
          </div>
        ) : null}
        {flow.ready && flow.error ? <p className="p-4 text-sm text-destructive">{flow.error}</p> : null}
        {flow.ready && flow.business && customerId ? (
          <Profile
            businessId={flow.business.id}
            currency={flow.business.currency}
            timeZone={flow.business.timezone}
            customerId={customerId}
            supabase={flow.supabase}
            onUpdated={onUpdated}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

function Profile({
  businessId,
  currency,
  timeZone,
  customerId,
  supabase,
  onUpdated,
}: {
  businessId: string
  currency: string
  timeZone: string
  customerId: string
  supabase: ReturnType<typeof useBusiness>["supabase"]
  onUpdated?: () => void
}) {
  const [customer, setCustomer] = useState<CustomerRecord | null>(null)
  const [missing, setMissing] = useState(false)
  const [orders, setOrders] = useState<OrderRecord[]>([])
  const [lines, setLines] = useState<OrderLineRecord[]>([])
  const [payments, setPayments] = useState<PaymentRecord[]>([])
  const [quotes, setQuotes] = useState<QuoteRecord[]>([])
  const [quoteLines, setQuoteLines] = useState<QuoteLine[]>([])
  const [bills, setBills] = useState<BillRecord[]>([])
  const [billLines, setBillLines] = useState<BillLine[]>([])
  const [deals, setDeals] = useState<DealRecord[]>([])
  const [notes, setNotes] = useState<NoteRecord[]>([])
  const [ledger, setLedger] = useState<LedgerRow[]>([])
  const [outstanding, setOutstanding] = useState(0)
  const [maxLimit, setMaxLimit] = useState(0)
  const [creditEnabled, setCreditEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState<CustomerDraft | null>(null)
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const [notePending, setNotePending] = useState(false)
  const [payAmount, setPayAmount] = useState("")
  const [payMethod, setPayMethod] = useState("cash")
  const [payPending, setPayPending] = useState(false)
  const [billQuery, setBillQuery] = useState("")
  const [tab, setTab] = useState("details")

  const load = useCallback(async () => {
    setLoading(true)
    setMissing(false)
    const customerRes = await supabase
      .from("customers")
      .select("id, name, email, phone, notes, status, address, customer_type, credit_limit, created_at, updated_at")
      .eq("business_id", businessId)
      .eq("id", customerId)
      .maybeSingle()
    if (customerRes.error) {
      toast.error(customerRes.error.message)
      setLoading(false)
      return
    }
    if (!customerRes.data) {
      setCustomer(null)
      setMissing(true)
      setLoading(false)
      return
    }
    setCustomer(customerRes.data as CustomerRecord)
    const [orderRes, quoteRes, billRes, dealRes, noteRes, ledgerRes, settingsRes, balances] = await Promise.all([
      supabase
        .from("orders")
        .select("id, customer_id, number, status, source, total, notes, created_at")
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("quotations")
        .select("id, number, status, total, created_at")
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("bills")
        .select("id, number, status, total, created_at")
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("deals")
        .select("id, customer_id, title, stage, amount, created_at")
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("crm_activities")
        .select("id, kind, body, occurred_at")
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("occurred_at", { ascending: false })
        .limit(200),
      supabase
        .from("customer_ledger")
        .select("id, amount, kind, note, created_at")
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: true })
        .limit(500),
      supabase
        .from("business_settings")
        .select("credit_enabled, max_credit_limit")
        .eq("business_id", businessId)
        .maybeSingle(),
      callRpc<{ customer_id: string; outstanding: number | string }[]>(supabase, "customer_credit_balances", {
        p_business_id: businessId,
      }).catch(() => [] as { customer_id: string; outstanding: number | string }[]),
    ])
    const firstError = orderRes.error || quoteRes.error || billRes.error || dealRes.error || noteRes.error || ledgerRes.error || settingsRes.error
    if (firstError) {
      toast.error(firstError.message)
      setLoading(false)
      return
    }
    const orderRows = (orderRes.data ?? []) as OrderRecord[]
    const quoteRows = (quoteRes.data ?? []) as QuoteRecord[]
    const billRows = (billRes.data ?? []) as BillRecord[]
    const orderIds = orderRows.map((order) => order.id)
    const quoteIds = quoteRows.map((quote) => quote.id)
    const billIds = billRows.map((bill) => bill.id)
    const [lineRes, paymentRes, quoteLineRes, billLineRes] = await Promise.all([
      orderIds.length
        ? supabase
            .from("order_lines")
            .select("id, order_id, description, quantity, line_total")
            .eq("business_id", businessId)
            .in("order_id", orderIds)
        : Promise.resolve({ data: [], error: null }),
      orderIds.length
        ? supabase
            .from("payments")
            .select("id, order_id, bill_id, amount, status, method, created_at")
            .eq("business_id", businessId)
            .in("order_id", orderIds)
        : Promise.resolve({ data: [], error: null }),
      quoteIds.length
        ? supabase
            .from("quotation_lines")
            .select("quotation_id, description, quantity")
            .eq("business_id", businessId)
            .in("quotation_id", quoteIds)
        : Promise.resolve({ data: [], error: null }),
      billIds.length
        ? supabase
            .from("bill_lines")
            .select("bill_id, description, quantity")
            .eq("business_id", businessId)
            .in("bill_id", billIds)
        : Promise.resolve({ data: [], error: null }),
    ])
    const childError = lineRes.error || paymentRes.error || quoteLineRes.error || billLineRes.error
    if (childError) toast.error(childError.message)
    setOrders(orderRows)
    setQuotes(quoteRows)
    setBills(billRows)
    setDeals((dealRes.data ?? []) as DealRecord[])
    setNotes((noteRes.data ?? []) as NoteRecord[])
    setLedger((ledgerRes.data ?? []) as LedgerRow[])
    setMaxLimit(Number(settingsRes.data?.max_credit_limit ?? 0))
    setCreditEnabled(settingsRes.data?.credit_enabled !== false)
    const owed = balances.find((row) => row.customer_id === customerId)
    setOutstanding(Number(owed?.outstanding ?? 0) || 0)
    setLines((lineRes.data ?? []) as OrderLineRecord[])
    setPayments((paymentRes.data ?? []) as PaymentRecord[])
    setQuoteLines((quoteLineRes.data ?? []) as QuoteLine[])
    setBillLines((billLineRes.data ?? []) as BillLine[])
    setLoading(false)
  }, [businessId, customerId, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const linesByOrder = useMemo(() => {
    const map = new Map<string, OrderLineRecord[]>()
    for (const line of lines) map.set(line.order_id, [...(map.get(line.order_id) ?? []), line])
    return map
  }, [lines])

  const paymentsByOrder = useMemo(() => {
    const map = new Map<string, PaymentRecord[]>()
    for (const payment of payments) {
      if (!payment.order_id) continue
      map.set(payment.order_id, [...(map.get(payment.order_id) ?? []), payment])
    }
    return map
  }, [payments])

  const timeline = useMemo(() => {
    const items: TimelineItem[] = []
    for (const order of orders) {
      items.push({
        id: `order-${order.id}`,
        at: order.created_at,
        kind: "Order",
        title: order.number,
        detail: `${lineSummary(linesByOrder.get(order.id) ?? [])} · ${money(Number(order.total), currency)} · ${orderStatusLabel(order, paymentsByOrder.get(order.id) ?? [])}`,
      })
    }
    for (const payment of payments) {
      items.push({
        id: `payment-${payment.id}`,
        at: payment.created_at,
        kind: "Payment",
        title: `${payment.method.replaceAll("_", " ")} · ${payment.status}`,
        detail: money(Number(payment.amount), currency),
      })
    }
    for (const quote of quotes) {
      const quoteItems = quoteLines.filter((line) => line.quotation_id === quote.id)
      items.push({
        id: `quote-${quote.id}`,
        at: quote.created_at,
        kind: "Quotation",
        title: quote.number,
        detail: `${lineSummary(quoteItems)} · ${money(Number(quote.total), currency)} · ${quote.status}`,
      })
    }
    for (const bill of bills) {
      const billItems = billLines.filter((line) => line.bill_id === bill.id)
      items.push({
        id: `bill-${bill.id}`,
        at: bill.created_at,
        kind: "Bill",
        title: bill.number,
        detail: `${lineSummary(billItems)} · ${money(Number(bill.total), currency)} · ${bill.status}`,
      })
    }
    for (const deal of deals) {
      items.push({
        id: `deal-${deal.id}`,
        at: deal.created_at,
        kind: "Deal",
        title: deal.title,
        detail: `${deal.stage} · ${money(Number(deal.amount), currency)}`,
      })
    }
    for (const activity of notes) {
      items.push({
        id: `note-${activity.id}`,
        at: activity.occurred_at,
        kind: activity.kind === "note" ? "Note" : activity.kind,
        title: activity.body,
        detail: "",
      })
    }
    return items.sort((a, b) => b.at.localeCompare(a.at))
  }, [bills, billLines, currency, deals, linesByOrder, notes, orders, payments, paymentsByOrder, quoteLines, quotes])

  async function save(next: CustomerDraft) {
    if (!customer) return
    setPending(true)
    setFormError(null)
    const result = await supabase
      .from("customers")
      .update({
        name: next.name.trim(),
        customer_type: next.customer_type,
        phone: blankText(next.phone),
        email: blankText(next.email),
        address: blankText(next.address),
        notes: blankText(next.notes),
        credit_limit: Number(next.credit_limit) || 0,
        status: next.status,
      })
      .eq("id", customer.id)
      .eq("business_id", businessId)
    setPending(false)
    if (result.error) {
      setFormError(result.error.message)
      toast.error(result.error.message)
      return
    }
    setDraft(null)
    toast.success("Customer saved.")
    onUpdated?.()
    await load()
  }

  async function addNote() {
    const body = note.trim()
    if (!body || !customer) return
    setNotePending(true)
    const result = await supabase.from("crm_activities").insert({
      business_id: businessId,
      customer_id: customer.id,
      kind: "note",
      body,
    })
    setNotePending(false)
    if (result.error) {
      toast.error(result.error.message)
      return
    }
    setNote("")
    toast.success("Note added.")
    await load()
  }

  async function collect() {
    if (!customer) return
    setPayPending(true)
    try {
      await callRpc(supabase, "record_customer_payment", {
        p_business_id: businessId,
        p_customer_id: customer.id,
        p_amount: Number(payAmount),
        p_method: payMethod,
      })
      setPayAmount("")
      toast.success("Payment recorded.")
      onUpdated?.()
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record the payment")
    } finally {
      setPayPending(false)
    }
  }

  if (loading) {
    return (
      <div className="p-4">
        <FormSkeleton sections={2} />
      </div>
    )
  }
  if (missing || !customer) {
    return <p className="p-4 text-sm text-muted-foreground">This customer is not in the current business.</p>
  }

  const latest = lastOrder(orders)
  const spent = lifetimeValue(orders, payments)
  const statement = outstanding === 0 ? 0 : -outstanding
  const room = availableCredit(outstanding, Number(customer.credit_limit), maxLimit)
  const ceiling = effectiveCreditLimit(Number(customer.credit_limit), maxLimit)
  const creditChanges = creditTrail(ledger)
  const billNeedle = billQuery.trim().toLowerCase()
  const visibleBills = bills.filter((bill) => !billNeedle || bill.number.toLowerCase().includes(billNeedle))
  const visibleQuotes = quotes.filter((quote) => !billNeedle || quote.number.toLowerCase().includes(billNeedle))
  const visibleOrders = orders.filter((order) => {
    if (!billNeedle) return true
    const items = lineSummary(linesByOrder.get(order.id) ?? [])
    return [order.number, items, order.status].join(" ").toLowerCase().includes(billNeedle)
  })

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetHeader className="gap-3 border-b pr-12">
        <SheetTitle className="text-lg">{customer.name}</SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1">
            <Phone className="size-3.5" />
            {customer.phone || "No mobile"}
          </span>
          <span className={statement < 0 ? "text-destructive" : ""}>
            Outstanding {money(statement, currency)}
          </span>
          <span>Joined {stamp(customer.created_at, timeZone)}</span>
        </SheetDescription>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={customer.status} />
          <Badge variant="outline">{customerTypeLabel(customer.customer_type)}</Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setFormError(null)
              setDraft({
                id: customer.id,
                name: customer.name,
                customer_type: customer.customer_type === "business" ? "business" : "individual",
                phone: customer.phone ?? "",
                email: customer.email ?? "",
                address: customer.address ?? "",
                notes: customer.notes ?? "",
                credit_limit: String(customer.credit_limit ?? 0),
                status: customer.status === "inactive" ? "inactive" : "active",
              })
            }}
          >
            Edit
          </Button>
        </div>
      </SheetHeader>
      <Tabs
        value={tab}
        onValueChange={(next) => {
          if (typeof next === "string") setTab(next)
        }}
        className="min-h-0 flex-1 gap-0"
      >
        <TabsList variant="line" className="w-full justify-start border-b px-4">
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="bills">Bills</TabsTrigger>
          <TabsTrigger value="credit">Credit changes</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <TabsContent value="details" className="flex flex-col gap-6 p-4">
            <section className="grid gap-4 sm:grid-cols-3">
              <Metric label="Total spent" value={money(spent, currency)} />
              <Metric label="Total outstanding" value={money(statement, currency)} tone={statement < 0 ? "negative" : "muted"} />
              <Metric label="Credit limit" value={money(ceiling, currency)} />
              <Metric label="Available" value={creditEnabled ? money(room, currency) : "Credit off"} />
              <Metric label="Orders" value={String(orders.length)} />
              <Metric label="Last order" value={latest ? latest.number : "—"} detail={latest ? stamp(latest.created_at, timeZone) : undefined} />
              <Metric label="Open deals" value={money(openDealValue(deals), currency)} />
            </section>
            <section className="flex flex-col gap-2 border-t pt-4">
              <h2 className="font-medium">Loyalty</h2>
              <p className="text-sm text-muted-foreground">Loyalty program — not set up yet.</p>
            </section>
            <section className="flex flex-col gap-3 border-t pt-4">
              <h2 className="font-medium">Customer</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <ContactRow icon={Phone} label="Mobile" value={customer.phone || "—"} />
                <ContactRow icon={Mail} label="Email" value={customer.email || "—"} />
                <ContactRow icon={MapPin} label="Address" value={customer.address || "—"} />
              </div>
              {customer.notes ? <p className="text-sm text-muted-foreground">{customer.notes}</p> : null}
            </section>
            <section className="flex flex-col gap-2 border-t pt-4">
              <h2 className="font-medium">Deals</h2>
              {deals.length === 0 ? <p className="text-sm text-muted-foreground">No deals for this customer.</p> : null}
              {deals.map((deal) => (
                <div key={deal.id} className="flex items-center justify-between gap-3 text-sm">
                  <div className="flex flex-col">
                    <span className="font-medium">{deal.title}</span>
                    <span className="text-muted-foreground">{stamp(deal.created_at, timeZone)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={deal.stage} />
                    <span className="tabular-nums">{money(Number(deal.amount), currency)}</span>
                  </div>
                </div>
              ))}
            </section>
            <section className="flex flex-col gap-3 border-t pt-4">
              <h2 className="font-medium">Record payment</h2>
              <p className="text-sm text-muted-foreground">
                {creditEnabled
                  ? `Available ${money(room, currency)} of ${money(ceiling, currency)}.`
                  : "Credit sales are off. Payments still reduce what is owed."}
              </p>
              <div className="flex flex-wrap gap-2">
                <Input className="w-32" type="number" min="0" step="0.01" placeholder="Amount" value={payAmount} onChange={(event) => setPayAmount(event.target.value)} />
                <Select
                  value={payMethod}
                  items={{ cash: "Cash", card: "Card", bank_transfer: "Bank transfer" }}
                  onValueChange={(value) => setPayMethod(value ?? "cash")}
                >
                  <SelectTrigger size="sm" className="min-w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start" alignItemWithTrigger={false}>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="card">Card</SelectItem>
                    <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                  </SelectContent>
                </Select>
                <Button type="button" disabled={payPending || Number(payAmount) <= 0 || outstanding <= 0} onClick={() => void collect()}>
                  {payPending ? "Saving…" : "Record payment"}
                </Button>
              </div>
            </section>
          </TabsContent>
          <TabsContent value="bills" className="flex flex-col gap-4 p-4">
            <Input placeholder="Search by number" value={billQuery} onChange={(event) => setBillQuery(event.target.value)} />
            <RecordList
              title="Bills"
              empty="No bills yet."
              rows={visibleBills.map((bill) => ({
                id: bill.id,
                title: bill.number,
                type: "Sale",
                detail: lineSummary(billLines.filter((line) => line.bill_id === bill.id)),
                status: bill.status,
                total: money(Number(bill.total), currency),
                when: stamp(bill.created_at, timeZone),
              }))}
            />
            <RecordList
              title="Orders"
              empty="No orders yet."
              rows={visibleOrders.map((order) => ({
                id: order.id,
                title: order.number,
                type: order.source || "Order",
                detail: lineSummary(linesByOrder.get(order.id) ?? []),
                status: orderStatusLabel(order, paymentsByOrder.get(order.id) ?? []),
                total: money(Number(order.total), currency),
                when: stamp(order.created_at, timeZone),
                extra: paymentMethods(paymentsByOrder.get(order.id) ?? []).join(", "),
              }))}
            />
            <RecordList
              title="Quotations"
              empty="No quotations yet."
              rows={visibleQuotes.map((quote) => ({
                id: quote.id,
                title: quote.number,
                type: "Quotation",
                detail: lineSummary(quoteLines.filter((line) => line.quotation_id === quote.id)),
                status: quote.status,
                total: money(Number(quote.total), currency),
                when: stamp(quote.created_at, timeZone),
              }))}
            />
          </TabsContent>
          <TabsContent value="credit" className="p-4">
            {creditChanges.length === 0 ? <p className="text-sm text-muted-foreground">No credit changes yet.</p> : null}
            {creditChanges.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Old balance</TableHead>
                    <TableHead className="text-right">Change</TableHead>
                    <TableHead className="text-right">New balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {creditChanges.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">{row.kind === "sale" ? "Sale" : "Payment"}{row.note ? ` ${row.note}` : ""}</span>
                        </div>
                      </TableCell>
                      <TableCell>{stamp(row.created_at, timeZone)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(row.previous === 0 ? 0 : -row.previous, currency)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(-Number(row.amount), currency)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(row.next === 0 ? 0 : -row.next, currency)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </TabsContent>
          <TabsContent value="timeline" className="flex flex-col gap-4 p-4">
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                void addNote()
              }}
            >
              <Label htmlFor="customer-note">Add a comment</Label>
              <Textarea
                id="customer-note"
                value={note}
                placeholder="What happened"
                onChange={(event) => setNote(event.target.value)}
              />
              <div>
                <Button type="submit" disabled={notePending || note.trim().length === 0}>
                  {notePending ? "Posting…" : "Post"}
                </Button>
              </div>
            </form>
            {timeline.length === 0 ? <p className="text-sm text-muted-foreground">No history yet.</p> : null}
            {timeline.map((item) => (
              <div key={item.id} className="flex flex-col gap-1 border-b pb-3 last:border-b-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{item.kind}</Badge>
                  <span className="font-medium">{item.title}</span>
                </div>
                {item.detail ? <p className="text-sm text-muted-foreground">{item.detail}</p> : null}
                <p className="text-xs text-muted-foreground">{stamp(item.at, timeZone)}</p>
              </div>
            ))}
          </TabsContent>
        </div>
      </Tabs>
      <CustomerFormDialog
        open={draft !== null}
        draft={draft ?? {
          id: customer.id,
          name: customer.name,
          customer_type: customer.customer_type === "business" ? "business" : "individual",
          phone: customer.phone ?? "",
          email: customer.email ?? "",
          address: customer.address ?? "",
          notes: customer.notes ?? "",
          credit_limit: String(customer.credit_limit ?? 0),
          status: customer.status === "inactive" ? "inactive" : "active",
        }}
        pending={pending}
        error={formError}
        onOpenChange={(open) => {
          if (!open) setDraft(null)
        }}
        onSubmit={(next) => void save(next)}
      />
    </div>
  )
}

function creditTrail(rows: LedgerRow[]) {
  const items: (LedgerRow & { previous: number; next: number })[] = []
  let running = 0
  for (const row of rows) {
    const previous = running
    running = roundMoney(running + Number(row.amount))
    items.push({ ...row, previous, next: running })
  }
  return items.reverse()
}

function Metric({
  label,
  value,
  detail,
  tone = "default",
}: {
  label: string
  value: string
  detail?: string
  tone?: "default" | "muted" | "negative"
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={tone === "negative" ? "font-medium text-destructive tabular-nums" : "font-medium tabular-nums"}>{value}</span>
      {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
    </div>
  )
}

function ContactRow({ icon: Icon, label, value }: { icon: typeof Phone; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon className="mt-0.5 size-4 text-muted-foreground" />
      <div className="flex flex-col">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span>{value}</span>
      </div>
    </div>
  )
}

function RecordList({
  title,
  empty,
  rows,
}: {
  title: string
  empty: string
  rows: { id: string; title: string; type: string; detail: string; status: string; total: string; when: string; extra?: string }[]
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      {rows.map((row) => (
        <div key={row.id} className="grid grid-cols-[minmax(0,1.2fr)_auto_auto] items-start gap-3 border-b py-2 text-sm last:border-b-0">
          <div className="flex min-w-0 flex-col">
            <span className="font-medium">{row.title}</span>
            <span className="truncate text-muted-foreground">{row.detail || row.type}</span>
            {row.extra ? <span className="capitalize text-muted-foreground">{row.extra}</span> : null}
          </div>
          <StatusBadge status={row.status} />
          <div className="text-right">
            <div className="tabular-nums">{row.total}</div>
            <div className="text-xs text-muted-foreground">{row.when}</div>
          </div>
        </div>
      ))}
    </section>
  )
}
