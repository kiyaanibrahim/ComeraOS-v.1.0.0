"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { MinusIcon, PlusIcon, XIcon } from "lucide-react"

import { PosScreen } from "@/components/pos/pos-screen"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/sonner"
import { pushIslandReceipt } from "@/lib/island-toast"
import { dropQueued, enqueueSale, readCatalog, readQueue, writeCatalog, type OfflineTender } from "@/lib/pos/offline-queue"
import { availableCredit, roundMoney } from "@/lib/credit"
import { money, quantity } from "@/lib/flow/format"
import { addressLine, defaultThermalOptions, parseThermalOptions, paymentLabel, saleReceipt, type ThermalOptions } from "@/lib/print/receipt"
import { callRpc } from "@/lib/flow/rpc"
import { useDeskPathname } from "@/components/preview/preview-mode"
import { deskHref } from "@/lib/desk-path"
import { parseImeis } from "@/lib/imei"
import { findByCode, overlayOpen, useScanner } from "@/lib/scan"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import type { PosCatalog } from "@/lib/desk-load"
import { cn, randomUUID } from "@/lib/utils"

type ProductRow = {
  id: string
  sku: string
  barcode: string | null
  name: string
  price: number
  status: string
  category_id: string | null
  product_type: string
  parent_id: string | null
  tax_mode: string
  tax_rate: number | null
  track_imei: boolean
  track_expiry: boolean
}
type BundleComponent = { bundle_id: string; component_id: string; quantity: number }
type Balance = { product_id: string; location_id: string; quantity: number }
type BatchRow = { product_id: string; location_id: string; quantity: number; expires_on: string | null }
type LocationRow = { id: string; name: string; kind: string; parent_store_id?: string | null }
type RegisterRow = {
  id: string
  name: string
  location_id: string
  warehouse_id: string
  status: string
}
type SessionRow = {
  id: string
  register_id: string
  opening_cash: number
  opened_at: string
  opened_by: string | null
  status: string
}
type CustomerRow = {
  id: string
  name: string
  phone: string | null
  email: string | null
  address: string | null
  customer_type: string
  credit_limit: number
  status: string
}
type CartLine = { productId: string; name: string; price: number; quantity: number; onHand: number; imeis?: string[] }
type ImeiRow = { product_id: string; location_id: string | null; imei: string | null; status: string }
type PayMethod = "cash" | "card" | "bank_transfer" | "on_account"
type DiscountMode = "amount" | "percent"
type DraftTicket = {
  id: string
  number: string
  customer_id: string | null
  notes: string | null
  discount: number
  total: number
}
type SavedDraft = {
  id: string
  number: string
  customer_id: string | null
  notes: string | null
  discount: number
  total: number
}
type ParkedTicket = {
  key: string
  serverId: string | null
  number: string
  customerId: string | null
  total: number
  notes: string
  discountMode: DiscountMode
  discountInput: string
  cart: CartLine[]
  tendered: string
  transferRef: string
  method: PayMethod
  fromServer: boolean
}

function localTicketKey() {
  return `local:${randomUUID()}`
}

function contentNeedsScroll(el: HTMLElement) {
  const rect = el.getBoundingClientRect()
  const visibleTop = rect.top + el.clientTop
  const visibleBottom = visibleTop + el.clientHeight
  for (const node of el.querySelectorAll("*")) {
    if (!(node instanceof HTMLElement) || node.hidden || node.getAttribute("aria-hidden") === "true") continue
    const style = getComputedStyle(node)
    if (style.display === "none" || style.visibility === "hidden" || style.position === "fixed") continue
    const box = node.getBoundingClientRect()
    if (box.width <= 1 && box.height <= 1) continue
    if (box.right <= rect.left || box.left >= rect.right) continue
    const top = box.top + el.scrollTop
    const bottom = box.bottom + el.scrollTop
    if (bottom - visibleBottom > 1 || visibleTop - top > 1) return true
  }
  return false
}

function useNeedsScroll(ref: { current: HTMLElement | null }) {
  const [needs, setNeeds] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setNeeds(contentNeedsScroll(el))
    update()
    const resize = new ResizeObserver(update)
    resize.observe(el)
    for (const child of el.children) resize.observe(child)
    const mutation = new MutationObserver(() => {
      update()
      for (const child of el.children) resize.observe(child)
    })
    mutation.observe(el, { childList: true, subtree: true, characterData: true })
    return () => {
      resize.disconnect()
      mutation.disconnect()
    }
  }, [ref])
  return needs
}
const PAY_METHODS: { id: PayMethod; label: string }[] = [
  { id: "bank_transfer", label: "Bank transfer" },
  { id: "cash", label: "Cash" },
  { id: "card", label: "Card" },
  { id: "on_account", label: "Credit" },
]

export function PosDesk({
  businessKey,
  initial = null,
}: {
  businessKey: string
  initial?: PosCatalog | null
}) {
  return (
    <PosScreen
      businessKey={businessKey}
      title="Sell"
      description="Take payment from the open register."
    >
      {({ business, supabase }) => (
        <Desk businessKey={businessKey} business={business} supabase={supabase} initial={initial} />
      )}
    </PosScreen>
  )
}

function Desk({
  businessKey,
  business,
  supabase,
  initial,
}: {
  businessKey: string
  business: BusinessRecord
  supabase: FlowClient
  initial: PosCatalog | null
}) {
  const pathname = useDeskPathname()
  const [products, setProducts] = useState<ProductRow[]>(initial?.products ?? [])
  const [imeis, setImeis] = useState<ImeiRow[]>(initial?.imeis ?? [])
  const [batches, setBatches] = useState<BatchRow[]>(initial?.batches ?? [])
  const [imeiProduct, setImeiProduct] = useState<ProductRow | null>(null)
  const [imeiScan, setImeiScan] = useState("")
  const [scanError, setScanError] = useState("")
  const searchRef = useRef<HTMLInputElement>(null)
  const imeiScanRef = useRef<HTMLInputElement>(null)
  const [bundleComponents, setBundleComponents] = useState<BundleComponent[]>(initial?.bundles ?? [])
  const [blockedSales, setBlockedSales] = useState<Set<string>>(
    new Set((initial?.blocked ?? []).map((row) => `${row.product_id}:${row.location_id}`)),
  )
  const [variantParent, setVariantParent] = useState<ProductRow | null>(null)
  const [categories, setCategories] = useState<{ id: string; name: string }[]>(initial?.categories ?? [])
  const [balances, setBalances] = useState<Balance[]>(initial?.balances ?? [])
  const [locations, setLocations] = useState<LocationRow[]>(initial?.locations ?? [])
  const [registers, setRegisters] = useState<RegisterRow[]>(initial?.registers ?? [])
  const [customers, setCustomers] = useState<CustomerRow[]>(initial?.customers ?? [])
  const [session, setSession] = useState<SessionRow | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [receiptOptions, setReceiptOptions] = useState<ThermalOptions>(defaultThermalOptions)
  const [receiptAddress, setReceiptAddress] = useState("")
  const [cashier, setCashier] = useState("")
  const [registerId, setRegisterId] = useState("")
  const [search, setSearch] = useState("")
  const [customerQuery, setCustomerQuery] = useState("")
  const [customerId, setCustomerId] = useState("")
  const [customerIndex, setCustomerIndex] = useState(0)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState("")
  const [newPhone, setNewPhone] = useState("")
  const [newAddress, setNewAddress] = useState("")
  const [cart, setCart] = useState<CartLine[]>([])
  const [notes, setNotes] = useState("")
  const [method, setMethod] = useState<PayMethod>("card")
  const [tendered, setTendered] = useState("")
  const [transferRef, setTransferRef] = useState("")
  const [busy, setBusy] = useState(false)
  const [taxRate, setTaxRate] = useState(initial?.settings?.tax_rate ?? 0)
  const [discountMode, setDiscountMode] = useState<DiscountMode>("amount")
  const [discountInput, setDiscountInput] = useState("")
  const [sellBelowZero, setSellBelowZero] = useState(Boolean(initial?.settings?.sell_below_zero))
  const [acceptCash, setAcceptCash] = useState(initial?.settings?.accept_cash !== false)
  const [acceptCard, setAcceptCard] = useState(initial?.settings?.accept_card !== false)
  const [acceptBank, setAcceptBank] = useState(initial?.settings?.accept_bank_transfer !== false)
  const [creditEnabled, setCreditEnabled] = useState(initial?.settings?.credit_enabled !== false)
  const [defaultCreditLimit, setDefaultCreditLimit] = useState(initial?.settings?.default_credit_limit ?? 0)
  const [maxCreditLimit, setMaxCreditLimit] = useState(initial?.settings?.max_credit_limit ?? 0)
  const [owed, setOwed] = useState<Record<string, number>>({})
  const [pendingSales, setPendingSales] = useState(0)
  const [offline, setOffline] = useState(false)
  const [drafts, setDrafts] = useState<DraftTicket[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [qtyDraft, setQtyDraft] = useState<Record<string, string>>({})
  const [parked, setParked] = useState<Record<string, ParkedTicket>>({})
  const initialTicketKey = useState(localTicketKey)[0]
  const [activeKey, setActiveKey] = useState(initialTicketKey)
  const [ticketOrder, setTicketOrder] = useState<string[]>([initialTicketKey])
  const quoteParams = useSearchParams()
  const quoteId = quoteParams.get("quote")
  const requestedRegister = quoteParams.get("register")
  const loadedQuote = useRef<string | null>(null)
  const activeIdRef = useRef<string | null>(null)
  const activeKeyRef = useRef(initialTicketKey)
  const ticketOrderRef = useRef<string[]>([initialTicketKey])
  const parkedRef = useRef<Record<string, ParkedTicket>>({})
  const draftsRef = useRef<DraftTicket[]>([])
  const skipSave = useRef(false)
  const switching = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const ticketStrip = useRef<HTMLDivElement>(null)
  const checkoutCard = useRef<HTMLDivElement>(null)
  const checkoutBody = useRef<HTMLDivElement>(null)
  const cardScrolls = useNeedsScroll(checkoutCard)
  const bodyScrolls = useNeedsScroll(checkoutBody)
  activeKeyRef.current = activeKey
  ticketOrderRef.current = ticketOrder
  parkedRef.current = parked
  draftsRef.current = drafts

  const load = useCallback(async () => {
    const [productRes, categoryRes, balanceRes, locationRes, registerRes, customerRes, settingsRes, bundleRes, saleRes, imeiRes, batchRes] =
      await Promise.all([
      supabase
        .from("products")
        .select("id, sku, barcode, name, price, status, category_id, product_type, parent_id, tax_mode, tax_rate, track_imei, track_expiry")
        .eq("business_id", business.id)
        .eq("status", "active")
        .order("name"),
      supabase.from("categories").select("id, name").eq("business_id", business.id).order("name"),
      supabase
        .from("inventory_balances")
        .select("product_id, location_id, quantity")
        .eq("business_id", business.id),
      supabase.from("locations").select("id, name, kind, parent_store_id").eq("business_id", business.id).order("name"),
      supabase
        .from("registers")
        .select("id, name, location_id, warehouse_id, status")
        .eq("business_id", business.id)
        .eq("status", "active")
        .order("name"),
      supabase
        .from("customers")
        .select("id, name, phone, email, address, customer_type, credit_limit, status")
        .eq("business_id", business.id)
        .order("name")
        .limit(1000),
      supabase.from("business_settings").select("tax_rate, sell_below_zero, accept_cash, accept_card, accept_bank_transfer, credit_enabled, default_credit_limit, max_credit_limit").eq("business_id", business.id).maybeSingle(),
      supabase
        .from("bundle_components")
        .select("bundle_id, component_id, quantity")
        .eq("business_id", business.id),
      supabase
        .from("product_locations")
        .select("product_id, location_id, applicable")
        .eq("business_id", business.id)
        .eq("applicable", false),
      supabase.from("product_imeis").select("product_id, location_id, imei, status").eq("business_id", business.id).eq("status", "in_stock"),
      supabase.from("batches").select("product_id, location_id, quantity, expires_on").eq("business_id", business.id).gt("quantity", 0),
    ])
    const error =
      productRes.error ||
      categoryRes.error ||
      balanceRes.error ||
      locationRes.error ||
      registerRes.error ||
      customerRes.error ||
      settingsRes.error ||
      bundleRes.error ||
      saleRes.error ||
      imeiRes.error ||
      batchRes.error
    if (error) {
      const cached = readCatalog(business.id)
      if (cached) {
        setProducts(cached.products as ProductRow[])
        setCustomers(cached.customers as CustomerRow[])
        setBalances(cached.balances as Balance[])
        setBatches((cached.batches as BatchRow[] | undefined) ?? [])
        setCategories(cached.categories as { id: string; name: string }[])
        setLocations(cached.locations as LocationRow[])
        setRegisters((cached.registers as RegisterRow[]).filter((row) => row.location_id && row.warehouse_id))
        setBundleComponents(cached.bundles as BundleComponent[])
        setTaxRate(cached.taxRate)
        setSellBelowZero(cached.sellBelowZero)
        setAcceptCash(cached.acceptCash)
        setAcceptCard(cached.acceptCard)
        setAcceptBank(cached.acceptBank)
        setCreditEnabled(cached.creditEnabled !== false)
        setDefaultCreditLimit(Number(cached.defaultCreditLimit ?? 0))
        setMaxCreditLimit(Number(cached.maxCreditLimit ?? 0))
        setOffline(true)
        toast.error("Offline. Using the last saved catalogue.")
        return
      }
      toast.error(error.message)
    }

    const tills = (registerRes.data ?? []).filter(
      (row): row is RegisterRow => Boolean(row.location_id && row.warehouse_id),
    )
    setProducts(((productRes.data as ProductRow[] | null) ?? []).map((row) => ({
      ...row,
      track_imei: Boolean(row.track_imei),
      track_expiry: Boolean(row.track_expiry),
    })))
    setImeis((imeiRes.data as ImeiRow[] | null) ?? [])
    setBatches(((batchRes.data as BatchRow[] | null) ?? []).map((row) => ({ ...row, quantity: Number(row.quantity) })))
    setBundleComponents((bundleRes.data as BundleComponent[] | null) ?? [])
    setCategories(categoryRes.data ?? [])
    setBalances(balanceRes.data ?? [])
    setLocations(locationRes.data ?? [])
    setRegisters(tills)
    setCustomers(customerRes.data ?? [])
    setTaxRate(Number(settingsRes.data?.tax_rate ?? 0))
    setSellBelowZero(Boolean(settingsRes.data?.sell_below_zero))
    setAcceptCash(settingsRes.data?.accept_cash !== false)
    setAcceptCard(settingsRes.data?.accept_card !== false)
    setAcceptBank(settingsRes.data?.accept_bank_transfer !== false)
    setCreditEnabled(settingsRes.data?.credit_enabled !== false)
    setDefaultCreditLimit(Number(settingsRes.data?.default_credit_limit ?? 0))
    setMaxCreditLimit(Number(settingsRes.data?.max_credit_limit ?? 0))
    setBlockedSales(new Set((saleRes.data ?? []).map((row) => `${row.product_id}:${row.location_id}`)))
    setOffline(typeof navigator !== "undefined" && !navigator.onLine)
    if (!error) writeCatalog(business.id, {
      products: productRes.data ?? [],
      customers: customerRes.data ?? [],
      balances: balanceRes.data ?? [],
      batches: batchRes.data ?? [],
      categories: categoryRes.data ?? [],
      registers: tills,
      locations: locationRes.data ?? [],
      bundles: bundleRes.data ?? [],
      taxRate: Number(settingsRes.data?.tax_rate ?? 0),
      sellBelowZero: Boolean(settingsRes.data?.sell_below_zero),
      acceptCash: settingsRes.data?.accept_cash !== false,
      acceptCard: settingsRes.data?.accept_card !== false,
      acceptBank: settingsRes.data?.accept_bank_transfer !== false,
      creditEnabled: settingsRes.data?.credit_enabled !== false,
      defaultCreditLimit: Number(settingsRes.data?.default_credit_limit ?? 0),
      maxCreditLimit: Number(settingsRes.data?.max_credit_limit ?? 0),
    })

    setRegisterId((current) =>
      current && tills.some((row) => row.id === current)
        ? current
        : requestedRegister && tills.some((row) => row.id === requestedRegister)
          ? requestedRegister
          : tills[0]?.id || "",
    )
  }, [business.id, requestedRegister, supabase])

  useEffect(() => {
    if (initial) {
      const tills = initial.registers
      const nextRegisterId =
        requestedRegister && tills.some((row) => row.id === requestedRegister)
          ? requestedRegister
          : tills[0]?.id || ""
      setRegisterId(nextRegisterId)
      return
    }
    void load()
  }, [initial, load, requestedRegister])

  useEffect(() => {
    if (!registerId) {
      setSession(null)
      setDrafts([])
      return
    }
    let cancelled = false
    void supabase
      .from("register_sessions")
      .select("id, register_id, opening_cash, opened_at, opened_by, status")
      .eq("business_id", business.id)
      .eq("register_id", registerId)
      .eq("status", "open")
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) toast.error(error.message)
        setSession(
          data
            ? {
                id: data.id,
                register_id: data.register_id,
                opening_cash: Number(data.opening_cash),
                opened_at: data.opened_at,
                opened_by: data.opened_by,
                status: data.status,
              }
            : null,
        )
      })
    return () => {
      cancelled = true
    }
  }, [business.id, registerId, supabase])

  useEffect(() => {
    setPendingSales(readQueue(business.id).length)
    let stopped = false
    async function flush() {
      const queued = readQueue(business.id)
      for (const sale of queued) {
        if (stopped) return
        try {
          await callRpc(supabase, "complete_pos_sale", {
            p_business_id: sale.businessId,
            p_register_id: sale.registerId,
            p_lines: sale.lines,
            p_method: "split",
            p_tenders: sale.tenders,
            p_notes: sale.notes,
            p_customer_id: sale.customerId,
            p_discount: sale.discount,
            p_draft_id: sale.draftId,
            p_client_sale_id: sale.id,
          })
          dropQueued(business.id, sale.id)
        } catch (error) {
          if (typeof navigator !== "undefined" && !navigator.onLine) return
          toast.error(error instanceof Error ? error.message : "Could not sync an offline sale")
          return
        }
      }
      if (!stopped) setPendingSales(readQueue(business.id).length)
    }
    function onOnline() {
      setOffline(false)
      void flush()
    }
    function onOffline() {
      setOffline(true)
    }
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    if (typeof navigator !== "undefined" && navigator.onLine) void flush()
    return () => {
      stopped = true
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
    }
  }, [business.id, supabase])

  const refreshOwed = useCallback(async () => {
    try {
      const rows = await callRpc<{ customer_id: string; outstanding: number | string }[]>(supabase, "customer_credit_balances", {
        p_business_id: business.id,
      })
      setOwed(Object.fromEntries(rows.map((row) => [row.customer_id, Number(row.outstanding) || 0])))
    } catch {
      const { data } = await supabase.from("customer_ledger").select("customer_id, amount").eq("business_id", business.id)
      const next: Record<string, number> = {}
      for (const row of data ?? []) {
        next[row.customer_id] = (next[row.customer_id] ?? 0) + Number(row.amount)
      }
      setOwed(next)
    }
  }, [business.id, supabase])

  useEffect(() => {
    void refreshOwed()
  }, [refreshOwed, pendingSales])

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null))
  }, [supabase])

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
      if (!templateRes.error) setReceiptOptions(parseThermalOptions(templateRes.data?.options))
      if (!settingsRes.error) setReceiptAddress(addressLine(settingsRes.data?.address))
      if (!profileRes.error) setCashier(profileRes.data?.display_name ?? "")
    })()
    return () => {
      cancelled = true
    }
  }, [business.id, supabase])

  const selected = registers.find((row) => row.id === registerId) ?? null
  function blockedHere(productId: string) {
    return selected?.location_id ? blockedSales.has(`${productId}:${selected.location_id}`) : false
  }
  const placeName = useMemo(() => {
    return (id: string) => {
      const location = locations.find((row) => row.id === id)
      if (!location) return "Location"
      if (location.parent_store_id) return locations.find((row) => row.id === location.parent_store_id)?.name ?? location.name
      return location.name
    }
  }, [locations])
  const registerItems = Object.fromEntries(
    registers.map((row) => [row.id, placeName(row.location_id)]),
  )
  const stock = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of balances) {
      if (row.location_id === selected?.warehouse_id) map.set(row.product_id, Number(row.quantity))
    }
    for (const product of products) {
      if (product.track_imei) {
        map.set(
          product.id,
          imeis.filter((unit) => unit.product_id === product.id && unit.location_id === selected?.warehouse_id && unit.imei).length,
        )
        continue
      }
      if (!product.track_expiry) continue
      const today = new Date().toISOString().slice(0, 10)
      map.set(
        product.id,
        batches
          .filter(
            (batch) =>
              batch.product_id === product.id &&
              batch.location_id === selected?.warehouse_id &&
              Number(batch.quantity) > 0 &&
              Boolean(batch.expires_on) &&
              (batch.expires_on as string) >= today,
          )
          .reduce((sum, batch) => sum + Number(batch.quantity), 0),
      )
    }
    return map
  }, [balances, batches, imeis, products, selected?.warehouse_id])

  useEffect(() => {
    if (!quoteId || loadedQuote.current === quoteId || products.length === 0) return
    loadedQuote.current = quoteId
    void (async () => {
      const [quoteRes, lineRes] = await Promise.all([
        supabase
          .from("quotations")
          .select("customer_id, status")
          .eq("business_id", business.id)
          .eq("id", quoteId)
          .maybeSingle(),
        supabase
          .from("quotation_lines")
          .select("product_id, description, quantity, unit_price")
          .eq("business_id", business.id)
          .eq("quotation_id", quoteId),
      ])
      if (quoteRes.error || lineRes.error) {
        toast.error(quoteRes.error?.message ?? lineRes.error?.message ?? "Could not load the quotation")
        return
      }
      if (quoteRes.data?.status === "accepted") {
        toast.error("That quote is already an order.")
        return
      }
      const next = (lineRes.data ?? []).flatMap((line) => {
        if (!line.product_id) return []
        return [
          {
            productId: line.product_id,
            name: line.description,
            price: Number(line.unit_price),
            quantity: Number(line.quantity),
            onHand: stock.get(line.product_id) ?? Number(line.quantity),
          },
        ]
      })
      if (next.length === 0) {
        toast.error("That quotation has no products to sell.")
        return
      }
      activeIdRef.current = null
      setActiveId(null)
      setCart(next)
      setCustomerId(quoteRes.data?.customer_id ?? "")
      setDiscountMode("amount")
      setDiscountInput("")
      toast.success("Quotation loaded into the cart.")
    })()
  }, [business.id, products.length, quoteId, stock, supabase])

  const categoryName = useMemo(() => {
    const map = new Map(categories.map((category) => [category.id, category.name]))
    return (id: string | null) => (id ? map.get(id) ?? "Products" : "Products")
  }, [categories])

  function availableQty(product: ProductRow) {
    if (product.product_type === "variable") {
      return products
        .filter((item) => item.parent_id === product.id && item.status === "active" && !blockedHere(item.id))
        .reduce((sum, variant) => sum + (stock.get(variant.id) ?? 0), 0)
    }
    if (product.product_type === "bundle") {
      const parts = bundleComponents.filter((item) => item.bundle_id === product.id)
      if (parts.length === 0) return 0
      return Math.min(
        ...parts.map((part) => Math.floor((stock.get(part.component_id) ?? 0) / Number(part.quantity || 1))),
      )
    }
    return stock.get(product.id) ?? 0
  }

  const query = search.trim().toLowerCase()
  const sellable = products.filter((product) => {
    if (product.product_type === "variant") return false
    if (product.product_type === "standard" && blockedHere(product.id)) return false
    if (product.product_type === "variable") {
      const children = products.filter((item) => item.parent_id === product.id && item.status === "active")
      if (children.length > 0 && children.every((child) => blockedHere(child.id))) return false
    }
    if (!sellBelowZero && availableQty(product) <= 0) return false
    if (!query) return true
    return (
      product.name.toLowerCase().includes(query) ||
      product.sku.toLowerCase().includes(query) ||
      (product.barcode ?? "").toLowerCase().includes(query)
    )
  })
  const groups = useMemo(() => {
    const map = new Map<string, ProductRow[]>()
    for (const product of sellable) {
      const label = categoryName(product.category_id)
      map.set(label, [...(map.get(label) ?? []), product])
    }
    return [...map.entries()]
  }, [categoryName, sellable])

  const customerNeedle = customerQuery.trim().toLowerCase()
  const customerMatches = customers.filter((customer) => {
    if (customer.status !== "active" || !customerNeedle) return false
    return [customer.name, customer.phone, customer.email, customer.address]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(customerNeedle)
  }).slice(0, 6)
  const selectedCustomer = customers.find((customer) => customer.id === customerId) ?? null
  const activeCustomerIndex = customerMatches.length === 0 ? 0 : Math.min(customerIndex, customerMatches.length - 1)

  function chooseCustomer(customer: CustomerRow) {
    setCustomerId(customer.id)
    setCustomerQuery("")
    setCustomerIndex(0)
  }

  function onCustomerKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (selectedCustomer || customerMatches.length === 0) return
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setCustomerIndex((activeCustomerIndex + 1) % customerMatches.length)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setCustomerIndex((activeCustomerIndex - 1 + customerMatches.length) % customerMatches.length)
    } else if (event.key === "Enter") {
      const customer = customerMatches[activeCustomerIndex]
      if (!customer) return
      event.preventDefault()
      chooseCustomer(customer)
    }
  }

  const subtotal = cart.reduce((sum, line) => sum + line.price * line.quantity, 0)
  const requestedDiscount =
    discountMode === "percent" ? (subtotal * (Number(discountInput) || 0)) / 100 : Number(discountInput) || 0
  const discount = Math.round(Math.min(Math.max(requestedDiscount, 0), subtotal) * 100) / 100
  const taxable = Math.round((subtotal - discount) * 100) / 100
  const tax = Math.round((taxable * taxRate) / 100 * 100) / 100
  const total = Math.round((taxable + tax) * 100) / 100
  const cashReceived = Number(tendered) || 0
  const changeDue = method === "cash" ? Math.max(0, cashReceived - total) : 0
  const heldByMe = Boolean(session && userId && session.opened_by === userId)
  const registerOpen = heldByMe

  function chooseRegister(next: string) {
    skipSave.current = true
    activeIdRef.current = null
    setActiveId(null)
    const key = localTicketKey()
    activeKeyRef.current = key
    setActiveKey(key)
    setTicketOrder([key])
    setParked({})
    setQtyDraft({})
    setCart([])
    setNotes("")
    setCustomerId("")
    setCustomerQuery("")
    setDiscountInput("")
    setTendered("")
    setTransferRef("")
    setRegisterId(next)
  }

  function setQty(product: ProductRow, next: number) {
    if (!registerOpen) return
    if (product.product_type === "variable") {
      setVariantParent(product)
      return
    }
    if (product.track_imei) {
      setScanError("")
      setImeiProduct(product)
      return
    }
    const onHand = availableQty(product)
    const quantity = sellBelowZero ? Math.max(0, next) : Math.min(onHand, Math.max(0, next))
    setCart((current) => {
      if (quantity <= 0) return current.filter((line) => line.productId !== product.id)
      const existing = current.find((line) => line.productId === product.id)
      if (!existing) {
        return [...current, { productId: product.id, name: product.name, price: Number(product.price), quantity, onHand }]
      }
      return current.map((line) => (line.productId === product.id ? { ...line, quantity, onHand } : line))
    })
  }

  function removeLine(productId: string) {
    setQtyDraft((current) => {
      if (!(productId in current)) return current
      const next = { ...current }
      delete next[productId]
      return next
    })
    setCart((current) => current.filter((line) => line.productId !== productId))
  }

  function commitLineQty(line: CartLine, raw: string) {
    const product = products.find((item) => item.id === line.productId)
    const next = Number(raw)
    if (!product || raw.trim() === "" || !Number.isFinite(next) || next <= 0) {
      removeLine(line.productId)
      return
    }
    setQty(product, next)
  }

  function addSellable(product: ProductRow, next: number) {
    if (!registerOpen) return
    if (product.product_type === "variable") {
      setVariantParent(product)
      return
    }
    setQty(product, next)
  }

  function addImeiToCart(product: ProductRow, imei: string) {
    if (!registerOpen) return false
    const unit = imeis.find(
      (row) => row.imei === imei && row.product_id === product.id && row.location_id === selected?.warehouse_id,
    )
    if (!unit) {
      const elsewhere = imeis.find((row) => row.imei === imei && row.location_id && row.location_id !== selected?.warehouse_id)
      setScanError(
        elsewhere?.location_id
          ? `That IMEI is in stock at ${placeName(elsewhere.location_id)}.`
          : "That IMEI is not in stock at this register.",
      )
      return false
    }
    setCart((current) => {
      const existing = current.find((line) => line.productId === product.id)
      if (existing?.imeis?.includes(imei)) return current
      if (!existing) {
        return [...current, { productId: product.id, name: product.name, price: Number(product.price), quantity: 1, onHand: availableQty(product), imeis: [imei] }]
      }
      const nextImeis = [...(existing.imeis ?? []), imei]
      return current.map((line) => (line.productId === product.id ? { ...line, imeis: nextImeis, quantity: nextImeis.length } : line))
    })
    setImeiProduct(null)
    setImeiScan("")
    setScanError("")
    return true
  }

  function openNewCustomer() {
    const typed = customerQuery.trim()
    const digits = typed.replace(/[^\d+]/g, "")
    const looksLikePhone = typed.length > 0 && digits.length >= typed.replace(/\s/g, "").length - 1 && /\d/.test(typed)
    setNewName(looksLikePhone ? "" : typed)
    setNewPhone(looksLikePhone ? typed : "")
    setNewAddress("")
    setCreating(true)
  }

  async function addCustomer() {
    const name = newName.trim()
    const phone = newPhone.trim()
    if (!name || !phone) {
      toast.error("Name and phone number are required.")
      return
    }
    setBusy(true)
    const { data, error } = await supabase
      .from("customers")
      .insert({
        business_id: business.id,
        name,
        phone,
        address: newAddress.trim() || null,
        customer_type: "individual",
        status: "active",
        credit_limit: defaultCreditLimit,
      })
      .select("id, name, phone, email, address, customer_type, credit_limit, status")
      .single()
    setBusy(false)
    if (error || !data) {
      toast.error(error?.message ?? "Could not add the customer")
      return
    }
    setCustomers((current) => [...current.filter((customer) => customer.id !== data.id), data].sort((a, b) => a.name.localeCompare(b.name)))
    setCustomerId(data.id)
    setCustomerQuery("")
    setCreating(false)
  }

  function focusSearch(select = false) {
    requestAnimationFrame(() => {
      const input = searchRef.current
      if (!input || overlayOpen('[role="dialog"], [role="alertdialog"]')) return
      input.focus()
      if (select) input.select()
    })
  }

  function scanProduct(raw: string) {
    const code = raw.trim().toLowerCase()
    if (!code || !registerOpen) return
    setScanError("")
    const reject = (message: string) => {
      setScanError(message)
      setSearch(raw.trim())
      focusSearch(true)
    }
    const scannedImei = imeis.find((unit) => (unit.imei ?? "").toLowerCase() === code)
    if (scannedImei?.imei) {
      if (scannedImei.location_id !== selected?.warehouse_id) {
        reject(`That IMEI is in stock at ${scannedImei.location_id ? placeName(scannedImei.location_id) : "another store"}.`)
        return
      }
      const product = products.find((item) => item.id === scannedImei.product_id)
      if (product) {
        addImeiToCart(product, scannedImei.imei)
        setSearch("")
        focusSearch()
        return
      }
    }
    const product = findByCode(products, code)
    if (!product) {
      reject(`No product matches ${raw.trim()}.`)
      return
    }
    setSearch("")
    if (product.product_type === "variable") {
      setVariantParent(product)
      return
    }
    const current = cart.find((line) => line.productId === product.id)
    addSellable(product, (current?.quantity ?? 0) + 1)
    if (!product.track_imei) focusSearch()
  }

  function onProductKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || !registerOpen || !search.trim()) return
    event.preventDefault()
    scanProduct(search)
  }

  useScanner(registerOpen, scanProduct)

  useEffect(() => {
    if (registerOpen && !imeiProduct) searchRef.current?.focus()
  }, [registerOpen, imeiProduct])

  function clearSaveTimer() {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
  }

  function rememberTicket(ticket: DraftTicket) {
    setDrafts((current) => {
      const index = current.findIndex((item) => item.id === ticket.id)
      if (index === -1) return [...current, ticket]
      const next = current.slice()
      next[index] = ticket
      return next
    })
  }

  function blankTicket() {
    skipSave.current = true
    activeIdRef.current = null
    setActiveId(null)
    setQtyDraft({})
    setCart([])
    setNotes("")
    setCustomerId("")
    setCustomerQuery("")
    setDiscountMode("amount")
    setDiscountInput("")
    setTendered("")
    setTransferRef("")
  }

  function parkedFromActive(saved: SavedDraft | null): ParkedTicket {
    const serverId = saved?.id ?? activeIdRef.current
    const known = serverId ? draftsRef.current.find((item) => item.id === serverId) : undefined
    return {
      key: activeKeyRef.current,
      serverId,
      number: saved?.number ?? known?.number ?? "New",
      customerId: customerId || null,
      total: saved ? Number(saved.total) : total,
      notes,
      discountMode,
      discountInput,
      cart,
      tendered,
      transferRef,
      method,
      fromServer: Boolean(serverId),
    }
  }

  function applyParked(ticket: ParkedTicket) {
    skipSave.current = true
    activeIdRef.current = ticket.serverId
    setActiveId(ticket.serverId)
    setQtyDraft({})
    setCart(ticket.cart)
    setNotes(ticket.notes)
    setCustomerId(ticket.customerId ?? "")
    setCustomerQuery("")
    setDiscountMode(ticket.discountMode)
    setDiscountInput(ticket.discountInput)
    setTendered(ticket.tendered)
    setTransferRef(ticket.transferRef)
    setMethod(ticket.method)
  }

  function parkRow(row: DraftTicket): ParkedTicket {
    return {
      key: row.id,
      serverId: row.id,
      number: row.number,
      customerId: row.customer_id,
      total: row.total,
      notes: row.notes ?? "",
      discountMode: "amount",
      discountInput: row.discount > 0 ? String(row.discount) : "",
      cart: [],
      tendered: "",
      transferRef: "",
      method: "card",
      fromServer: true,
    }
  }

  async function persistDraft(): Promise<SavedDraft | null> {
    if (!selected || !registerOpen) return null
    const orderId = activeIdRef.current
    if (cart.length === 0 && !orderId) return null
    const saved = await callRpc<SavedDraft | null>(supabase, "save_pos_draft", {
      p_business_id: business.id,
      p_register_id: selected.id,
      p_order_id: orderId,
      p_lines: cart.map((line) => ({ product_id: line.productId, quantity: line.quantity })),
      p_customer_id: customerId || null,
      p_notes: notes.trim() || null,
      p_discount: discount,
    })
    if (!saved) {
      if (orderId) setDrafts((current) => current.filter((item) => item.id !== orderId))
      activeIdRef.current = null
      setActiveId(null)
      return null
    }
    const ticket: SavedDraft = {
      id: saved.id,
      number: saved.number,
      customer_id: saved.customer_id,
      notes: saved.notes,
      discount: Number(saved.discount),
      total: Number(saved.total),
    }
    activeIdRef.current = ticket.id
    setActiveId(ticket.id)
    rememberTicket(ticket)
    return ticket
  }

  async function hydrate(id: string): Promise<boolean> {
    const [orderRes, lineRes] = await Promise.all([
      supabase
        .from("orders")
        .select("id, number, customer_id, notes, discount, total")
        .eq("business_id", business.id)
        .eq("id", id)
        .eq("status", "draft")
        .maybeSingle(),
      supabase
        .from("order_lines")
        .select("product_id, description, quantity, unit_price")
        .eq("business_id", business.id)
        .eq("order_id", id),
    ])
    if (orderRes.error || lineRes.error || !orderRes.data) {
      toast.error(orderRes.error?.message ?? lineRes.error?.message ?? "This draft is no longer open")
      return false
    }
    skipSave.current = true
    activeIdRef.current = orderRes.data.id
    setActiveId(orderRes.data.id)
    setQtyDraft({})
    setCustomerId(orderRes.data.customer_id ?? "")
    setCustomerQuery("")
    setNotes(orderRes.data.notes ?? "")
    setDiscountMode("amount")
    setDiscountInput(Number(orderRes.data.discount) > 0 ? String(orderRes.data.discount) : "")
    setTendered("")
    setCart((current) =>
      (lineRes.data ?? []).flatMap((line) => {
        if (!line.product_id) return []
        const prior = current.find((item) => item.productId === line.product_id)
        return [
          {
            productId: line.product_id,
            name: line.description,
            price: Number(line.unit_price),
            quantity: Number(line.quantity),
            onHand: stock.get(line.product_id) ?? Number(line.quantity),
            imeis: prior?.imeis,
          },
        ]
      }),
    )
    rememberTicket({
      id: orderRes.data.id,
      number: orderRes.data.number,
      customer_id: orderRes.data.customer_id,
      notes: orderRes.data.notes,
      discount: Number(orderRes.data.discount),
      total: Number(orderRes.data.total),
    })
    return true
  }

  async function focusTicket(key: string) {
    if (key === activeKeyRef.current || switching.current) return
    const target = parkedRef.current[key]
    if (!target) return
    switching.current = true
    clearSaveTimer()
    try {
      let saved: SavedDraft | null = null
      if (cart.length > 0 || activeIdRef.current) saved = await persistDraft()
      const leaving = parkedFromActive(saved)
      if (target.fromServer && target.serverId) {
        const opened = await hydrate(target.serverId)
        if (!opened) return
      } else {
        applyParked(target)
      }
      setParked((current) => {
        const next = { ...current, [leaving.key]: leaving }
        delete next[key]
        return next
      })
      activeKeyRef.current = key
      setActiveKey(key)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the ticket")
    } finally {
      switching.current = false
    }
  }

  async function startNewOrder() {
    if (switching.current) return
    switching.current = true
    clearSaveTimer()
    try {
      let saved: SavedDraft | null = null
      if (cart.length > 0 || activeIdRef.current) saved = await persistDraft()
      const leaving = parkedFromActive(saved)
      const key = localTicketKey()
      setParked((current) => ({ ...current, [leaving.key]: leaving }))
      setTicketOrder((current) => (current.includes(leaving.key) ? [...current, key] : [...current, leaving.key, key]))
      activeKeyRef.current = key
      setActiveKey(key)
      blankTicket()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the draft")
    } finally {
      switching.current = false
    }
  }

  async function discardTicket(key: string) {
    if (ticketOrderRef.current.length <= 1 || switching.current) return
    switching.current = true
    clearSaveTimer()
    const active = key === activeKeyRef.current
    const serverId = active ? activeIdRef.current : parkedRef.current[key]?.serverId ?? null
    if (active) skipSave.current = true
    try {
      if (serverId) {
        await callRpc(supabase, "discard_pos_draft", { p_business_id: business.id, p_order_id: serverId })
        setDrafts((current) => current.filter((item) => item.id !== serverId))
      }
      const remaining = ticketOrderRef.current.filter((item) => item !== key)
      if (!active) {
        setTicketOrder(remaining)
        setParked((current) => {
          const next = { ...current }
          delete next[key]
          return next
        })
        return
      }
      const nextKey = remaining.at(-1)
      if (!nextKey) {
        const fresh = localTicketKey()
        activeKeyRef.current = fresh
        setActiveKey(fresh)
        setTicketOrder([fresh])
        setParked({})
        blankTicket()
        return
      }
      const next = parkedRef.current[nextKey]
      setTicketOrder(remaining)
      setParked((current) => {
        const copy = { ...current }
        delete copy[key]
        delete copy[nextKey]
        return copy
      })
      activeKeyRef.current = nextKey
      setActiveKey(nextKey)
      if (next?.fromServer && next.serverId) {
        const opened = await hydrate(next.serverId)
        if (!opened) blankTicket()
      } else if (next) {
        applyParked(next)
      } else {
        blankTicket()
      }
    } catch (error) {
      if (active) skipSave.current = false
      toast.error(error instanceof Error ? error.message : "Could not discard the draft")
    } finally {
      switching.current = false
    }
  }

  useEffect(() => {
    if (!registerId || !session) {
      setDrafts([])
      const key = localTicketKey()
      activeKeyRef.current = key
      setActiveKey(key)
      setTicketOrder([key])
      setParked({})
      blankTicket()
      return
    }
    let cancelled = false
    void (async () => {
      const draftRes = await supabase
        .from("orders")
        .select("id, number, customer_id, notes, discount, total")
        .eq("business_id", business.id)
        .eq("register_id", registerId)
        .eq("source", "pos")
        .eq("status", "draft")
        .order("created_at", { ascending: true })
      if (cancelled) return
      if (draftRes.error) {
        toast.error(draftRes.error.message)
        return
      }
      const rows = (draftRes.data ?? []).map((row) => ({
        id: row.id,
        number: row.number,
        customer_id: row.customer_id,
        notes: row.notes,
        discount: Number(row.discount),
        total: Number(row.total),
      }))
      setDrafts(rows)
      if (cancelled) return
      if (quoteId) {
        const active = activeKeyRef.current
        const parkedRows = rows.filter((row) => row.id !== activeIdRef.current)
        setParked(Object.fromEntries(parkedRows.map((row) => [row.id, parkRow(row)])))
        setTicketOrder([active, ...parkedRows.map((row) => row.id).filter((id) => id !== active)])
        return
      }
      if (activeIdRef.current && rows.some((row) => row.id === activeIdRef.current)) return
      const latest = rows.at(-1)
      if (!latest) {
        const key = activeKeyRef.current.startsWith("local:") ? activeKeyRef.current : localTicketKey()
        activeKeyRef.current = key
        setActiveKey(key)
        setTicketOrder([key])
        setParked({})
        blankTicket()
        return
      }
      setParked(Object.fromEntries(rows.filter((row) => row.id !== latest.id).map((row) => [row.id, parkRow(row)])))
      setTicketOrder(rows.map((row) => row.id))
      activeKeyRef.current = latest.id
      setActiveKey(latest.id)
      await hydrate(latest.id)
    })()
    return () => {
      cancelled = true
    }
  }, [business.id, quoteId, registerId, session?.id, supabase])

  useEffect(() => {
    if (!registerOpen || !selected) return
    if (skipSave.current) {
      skipSave.current = false
      return
    }
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      void persistDraft().catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Could not save the draft")
      })
    }, 400)
    return () => clearSaveTimer()
  }, [cart, customerId, discount, notes, registerOpen, selected?.id])

  useEffect(() => {
    const node = ticketStrip.current
    if (!node) return
    node.scrollLeft = node.scrollWidth
  }, [ticketOrder.length])

  useEffect(() => {
    const node = ticketStrip.current
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      if (node.scrollWidth <= node.clientWidth) return
      event.preventDefault()
      node.scrollLeft += event.deltaY
    }
    node.addEventListener("wheel", onWheel, { passive: false })
    return () => node.removeEventListener("wheel", onWheel)
  }, [])

  function buildTenders(): OfflineTender[] {
    if (method === "on_account") return [{ method: "on_account", amount: total }]
    if (method === "cash") return [{ method: "cash", amount: total, tendered: cashReceived }]
    if (method === "bank_transfer") return [{ method: "bank_transfer", amount: total, external_ref: transferRef.trim() || undefined }]
    return [{ method: "card", amount: total }]
  }

  async function charge() {
    if (!selected || !registerOpen || cart.length === 0) return
    const tenders = buildTenders()
    const paid = Math.round(tenders.reduce((sum, row) => sum + row.amount, 0) * 100) / 100
    if (Math.abs(paid - total) > 0.009) {
      toast.error("Payments must equal the total.")
      return
    }
    const onAccount = roundMoney(tenders.filter((row) => row.method === "on_account").reduce((sum, row) => sum + row.amount, 0))
    if (onAccount > 0) {
      if (!creditEnabled) {
        toast.error("Customer credit is turned off for this business.")
        return
      }
      if (!customerId || !selectedCustomer) {
        toast.error("Choose a customer to sell on credit.")
        return
      }
      const room = availableCredit(owed[customerId] ?? 0, Number(selectedCustomer.credit_limit ?? 0), maxCreditLimit)
      if (onAccount > room + 0.009) {
        toast.error(`This sale passes the available credit of ${money(room, business.currency)}.`)
        return
      }
    }
    if (method === "cash" && cashReceived < total) {
      toast.error("Cash received is less than the total.")
      return
    }
    const clientSaleId = randomUUID()
    if (cart.some((line) => products.find((product) => product.id === line.productId)?.track_imei && (line.imeis?.length ?? 0) !== line.quantity)) {
      toast.error("Scan or choose one IMEI for each phone.")
      return
    }
    const lines = cart.map((line) => ({ product_id: line.productId, quantity: line.quantity, ...(line.imeis?.length ? { imeis: line.imeis } : {}) }))
    const disconnected = typeof navigator !== "undefined" && !navigator.onLine
    if (disconnected && cart.some((line) => (line.imeis?.length ?? 0) > 0 || products.find((product) => product.id === line.productId)?.track_imei)) {
      toast.error("IMEI sales need a connection.")
      return
    }
    if (disconnected) {
      if (tenders.some((row) => row.method === "on_account")) {
        toast.error("On-account sales need a connection.")
        return
      }
      enqueueSale({
        id: clientSaleId,
        businessId: business.id,
        registerId: selected.id,
        lines,
        tenders,
        notes: notes.trim() || null,
        customerId: customerId || null,
        discount,
        draftId: null,
        createdAt: new Date().toISOString(),
      })
      setPendingSales(readQueue(business.id).length)
      const offlineReceipt = saleReceipt({
        businessName: business.name,
        address: receiptAddress,
        cashier,
        register: selected.name,
        customer: selectedCustomer?.name ?? "Walk-in",
        customerPhone: selectedCustomer?.phone ?? "",
        customerAddress: selectedCustomer?.address ?? "",
        taxRate,
        billNumber: "Offline",
        currency: business.currency,
        timeZone: business.timezone,
        lines: cart.map((line) => ({
          name: line.name,
          code: products.find((product) => product.id === line.productId)?.sku ?? "",
          quantity: line.quantity,
          unitPrice: line.price,
          amount: line.price * line.quantity,
        })),
        subtotal,
        discount,
        tax,
        total,
        payment: paymentLabel(method),
        tendered: method === "cash" ? cashReceived : null,
        change: method === "cash" ? Math.max(0, cashReceived - total) : null,
        tenders: tenders.map((row) => ({
          method: row.method,
          amount: row.amount,
          tendered: row.method === "cash" ? row.tendered ?? row.amount : null,
        })),
        options: receiptOptions,
      })
      pushIslandReceipt({
        billNumber: "Offline",
        lines: offlineReceipt.lines.map((line) => ({ name: line.name, quantity: line.quantity, amount: line.amount })),
        subtotal,
        discount,
        tax,
        total,
        currency: business.currency,
        tendered: offlineReceipt.tendered,
        change: offlineReceipt.change,
        document: offlineReceipt,
        printNow: false,
      })
      blankTicket()
      toast.success("Sale saved on this device. It will sync when you reconnect.")
      return
    }
    clearSaveTimer()
    setBusy(true)
    try {
      const savedDraft = await persistDraft()
      const draftId = savedDraft?.id ?? null
      const sale = await callRpc<{
        id: string
        number: string
        bill_number: string
        lines: { name: string; quantity: number; price: number }[]
        subtotal: number
        discount: number
        tax: number
        tax_rate: number
        total: number
        method: string
        tendered: number
        change: number
      }>(supabase, "complete_pos_sale", {
        p_business_id: business.id,
        p_register_id: selected.id,
        p_lines: lines,
        p_method: method,
        p_tendered: method === "cash" ? cashReceived : null,
        p_notes: notes.trim() || null,
        p_customer_id: customerId || null,
        p_discount: discount,
        p_draft_id: draftId,
        p_tenders: tenders,
        p_client_sale_id: clientSaleId,
      })
      if (draftId) setDrafts((current) => current.filter((item) => item.id !== draftId))
      if (method === "bank_transfer" && transferRef.trim() && sale.id) {
        await supabase.from("payments").update({ external_ref: transferRef.trim() }).eq("business_id", business.id).eq("order_id", sale.id)
      }
      const completed = saleReceipt({
        businessName: business.name,
        address: receiptAddress,
        cashier,
        register: selected.name,
        customer: selectedCustomer?.name ?? "Walk-in",
        customerPhone: selectedCustomer?.phone ?? "",
        customerAddress: selectedCustomer?.address ?? "",
        taxRate,
        billNumber: sale.bill_number,
        currency: business.currency,
        timeZone: business.timezone,
        lines: (sale.lines ?? []).map((line, index) => ({
          name: line.name,
          code: products.find((product) => product.id === cart[index]?.productId)?.sku ?? "",
          quantity: Number(line.quantity),
          unitPrice: Number(line.price),
          amount: Number(line.price) * Number(line.quantity),
        })),
        subtotal: Number(sale.subtotal),
        discount: Number(sale.discount),
        tax: Number(sale.tax),
        total: Number(sale.total),
        payment: paymentLabel(sale.method || method),
        tendered: sale.method === "cash" ? Number(sale.tendered) : null,
        change: sale.method === "cash" ? Number(sale.change) : null,
        tenders: tenders.map((row) => ({
          method: row.method,
          amount: row.amount,
          tendered: row.method === "cash" ? row.tendered ?? row.amount : null,
        })),
        options: receiptOptions,
      })
      setTransferRef("")
      if (onAccount > 0 && customerId) {
        setOwed((current) => ({ ...current, [customerId]: roundMoney((current[customerId] ?? 0) + onAccount) }))
      }
      blankTicket()
      pushIslandReceipt({
        billNumber: sale.bill_number,
        lines: completed.lines.map((line) => ({ name: line.name, quantity: line.quantity, amount: line.amount })),
        subtotal: completed.subtotal,
        discount: completed.discount,
        tax: completed.tax,
        total: completed.total,
        currency: business.currency,
        tendered: completed.tendered,
        change: completed.change,
        document: completed,
        printNow: false,
      })
      await load()
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not complete the sale"
      const failedOffline = typeof navigator !== "undefined" && !navigator.onLine
      if (failedOffline && !tenders.some((row) => row.method === "on_account")) {
        enqueueSale({
          id: clientSaleId,
          businessId: business.id,
          registerId: selected.id,
          lines,
          tenders,
          notes: notes.trim() || null,
          customerId: customerId || null,
          discount,
          draftId: null,
          createdAt: new Date().toISOString(),
        })
        setPendingSales(readQueue(business.id).length)
        blankTicket()
        toast.success("Sale saved on this device. It will sync when you reconnect.")
        return
      }
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)] gap-4 overflow-hidden xl:grid-cols-[minmax(0,1fr)_minmax(16rem,32rem)] xl:grid-rows-1 xl:gap-x-6">
      <div className="flex min-h-0 flex-col gap-4 overflow-hidden">
        <div className="rounded-lg border px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              {registerOpen && selected
                ? `Ready. ${placeName(selected.location_id)} is open. Stock from ${placeName(selected.warehouse_id)}.`
                : session
                  ? "This register is open on another login."
                  : "Sell is locked until you open a register."}
            </p>
            {registers.length > 0 ? (
              <Select value={registerId} items={registerItems} onValueChange={(value) => chooseRegister(value ?? "")}>
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder="Register" />
                </SelectTrigger>
                <SelectContent>
                  {registers.map((row) => (
                    <SelectItem key={row.id} value={row.id}>
                      {placeName(row.location_id)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Button nativeButton={false} variant="outline" render={<Link href={deskHref(`/app/${businessKey}/pos/register`, pathname)} />}>
                Add a register
              </Button>
            )}
          </div>
        </div>

        <Input
          ref={searchRef}
          aria-label="Search or scan products"
          placeholder="Search products or scan a SKU, barcode, or IMEI and press Enter…"
          value={search}
          disabled={!registerOpen}
          aria-invalid={scanError && !imeiProduct ? true : undefined}
          onChange={(event) => {
            setSearch(event.target.value)
            setScanError("")
          }}
          onKeyDown={onProductKeyDown}
        />
        {scanError && !imeiProduct ? (
          <p role="alert" className="text-sm text-destructive">
            {scanError}
          </p>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto pr-5">
        {!selected ? (
          <p className="text-sm text-muted-foreground">Add a register before selling.</p>
        ) : !registerOpen ? (
          <p className="text-sm text-muted-foreground">Open the register, then search the catalog.</p>
        ) : sellable.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No stock in {placeName(selected.warehouse_id)}. Deliver a shipment there, then come back.
          </p>
        ) : (
          groups.map(([label, items]) => (
            <section key={label} className="mb-4 flex flex-col gap-3">
              <h2 className="text-xs tracking-wide text-muted-foreground uppercase">{label}</h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3">
                {items.map((product) => {
                  const line = cart.find((item) => item.productId === product.id)
                  const onHand = availableQty(product)
                  const isVariable = product.product_type === "variable"
                  return (
                    <Card key={product.id} className="gap-3 py-4">
                      <CardHeader className="px-4">
                        <CardDescription>
                          {product.sku}
                          {product.product_type !== "standard" ? ` · ${product.product_type}` : ""}
                        </CardDescription>
                        <CardTitle className="text-base">{product.name}</CardTitle>
                      </CardHeader>
                      <CardContent className="flex items-center justify-between gap-3 px-4">
                        <div className="font-medium tabular-nums">
                          {isVariable ? "From variants" : money(Number(product.price), business.currency)}
                        </div>
                        {isVariable ? (
                          <Button type="button" size="sm" onClick={() => setVariantParent(product)}>
                            Choose
                          </Button>
                        ) : line ? (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              onClick={() => addSellable(product, line.quantity - 1)}
                            >
                              <MinusIcon />
                            </Button>
                            <span className="w-8 text-center text-sm tabular-nums">{line.quantity}</span>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              disabled={line.quantity >= onHand}
                              onClick={() => addSellable(product, line.quantity + 1)}
                            >
                              <PlusIcon />
                            </Button>
                          </div>
                        ) : (
                          <Button type="button" size="sm" onClick={() => addSellable(product, 1)}>
                            Add
                          </Button>
                        )}
                      </CardContent>
                      <p className="px-4 text-xs text-muted-foreground">{quantity(onHand)} on hand</p>
                    </Card>
                  )
                })}
              </div>
            </section>
          ))
        )}
        </div>
      </div>

      <Card ref={checkoutCard} className={cn("flex min-h-0 flex-col overflow-x-hidden", cardScrolls ? "overflow-y-auto" : "overflow-y-hidden")}>
        <div className="flex shrink-0 items-stretch gap-2 px-5 pt-5">
          <div
            ref={ticketStrip}
            className="flex min-w-0 flex-1 snap-x snap-mandatory gap-2 overflow-x-scroll overscroll-x-contain pb-5"
          >
            {(ticketOrder.length > 0 ? ticketOrder : [activeKey]).map((key) => {
              const open = key === activeKey
              const ticket = open ? null : parked[key]
              if (!open && !ticket) return null
              const customer = open ? customerId || null : ticket?.customerId ?? null
              const name = customer
                ? customers.find((item) => item.id === customer)?.name ?? "Customer"
                : "Walk-in"
              const amount = open ? total : ticket?.total ?? 0
              const number = open ? drafts.find((item) => item.id === activeId)?.number ?? "New" : ticket?.number ?? "New"
              return (
                <div key={key} className="group relative w-[calc((100%-1rem)/3)] shrink-0 snap-start">
                  <button
                    type="button"
                    className={cn(
                      "flex h-full w-full flex-col gap-0.5 rounded-lg border px-3 py-2 pr-7 text-left",
                      open ? "border-foreground" : "hover:bg-muted",
                    )}
                    disabled={!registerOpen || busy}
                    onClick={() => void focusTicket(key)}
                  >
                    <span className="text-xs text-muted-foreground">{number}</span>
                    <span className="truncate text-sm">{name}</span>
                    <span className="text-sm font-medium tabular-nums">{money(amount, business.currency)}</span>
                  </button>
                  {ticketOrder.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Discard ${number}`}
                      className="absolute top-1.5 right-1.5 hidden size-5 items-center justify-center rounded-full text-muted-foreground group-hover:flex hover:text-foreground"
                      disabled={!registerOpen || busy}
                      onClick={() => void discardTicket(key)}
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              )
            })}
          </div>
          <div className="flex w-10 shrink-0 pb-5">
          <button
            type="button"
            aria-label="New order"
            className="flex w-full flex-1 items-center justify-center rounded-lg border hover:bg-muted"
            disabled={!registerOpen || busy}
            onClick={() => void startNewOrder()}
          >
            <PlusIcon className="size-4" />
          </button>
          </div>
        </div>
        <CardContent ref={checkoutBody} className={cn("flex min-h-0 flex-1 flex-col gap-6 overflow-x-hidden px-5 py-6", bodyScrolls ? "overflow-y-auto" : "overflow-y-hidden")}>
          <div className="flex flex-col gap-4">
            <div className="sticky top-0 z-10 shrink-0 bg-card pb-2">
              <CardDescription>Current order</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{money(total, business.currency)}</CardTitle>
            </div>
            {cart.length === 0 ? (
              <p className="text-sm text-muted-foreground">Add items to build the order.</p>
            ) : (
              cart.map((line) => (
                <div key={line.productId} className="flex items-center justify-between gap-3 border-b py-3">
                  <div className="min-w-0">
                    <div className="font-medium">{line.name}</div>
                    <div className="text-sm text-muted-foreground">{money(line.price, business.currency)} each</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Input
                      aria-label={`Quantity for ${line.name}`}
                      className="h-8 w-16 px-1 text-center tabular-nums"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      disabled={!registerOpen}
                      value={qtyDraft[line.productId] ?? String(line.quantity)}
                      onFocus={(event) => event.currentTarget.select()}
                      onValueChange={(value) => {
                        setQtyDraft((current) => ({ ...current, [line.productId]: value }))
                        const next = Number(value)
                        if (value.trim() === "" || !Number.isFinite(next) || next <= 0) return
                        const product = products.find((item) => item.id === line.productId)
                        if (product) setQty(product, next)
                      }}
                      onBlur={(event) => {
                        const raw = event.currentTarget.value
                        setQtyDraft((current) => {
                          if (!(line.productId in current)) return current
                          const next = { ...current }
                          delete next[line.productId]
                          return next
                        })
                        commitLineQty(line, raw)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur()
                      }}
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Remove ${line.name}`}
                      disabled={!registerOpen}
                      onClick={() => removeLine(line.productId)}
                    >
                      <XIcon />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="flex shrink-0 flex-col gap-2">
            <div className="flex gap-2">
              <Input
                placeholder="Search CRM customers…"
                value={customerQuery}
                disabled={!registerOpen}
                role="combobox"
                aria-expanded={customerMatches.length > 0 && !selectedCustomer}
                aria-activedescendant={
                  customerMatches.length > 0 && !selectedCustomer
                    ? `pos-customer-option-${customerMatches[activeCustomerIndex]?.id}`
                    : undefined
                }
                onChange={(event) => {
                  setCustomerQuery(event.target.value)
                  setCustomerIndex(0)
                  if (customerId) setCustomerId("")
                }}
                onKeyDown={onCustomerKeyDown}
              />
              <Button type="button" variant="outline" disabled={!registerOpen || busy} onClick={openNewCustomer}>
                New
              </Button>
            </div>
            {selectedCustomer ? (
              <div className="flex items-start gap-2 rounded-lg border px-3 py-2">
                <Link
                  href={deskHref(`/app/${businessKey}/crm/${selectedCustomer.id}`, pathname)}
                  className="min-w-0 flex-1 rounded-md text-sm hover:bg-muted"
                >
                  <p className="font-medium">{selectedCustomer.name}</p>
                  <p className="text-muted-foreground">
                    {[selectedCustomer.phone, selectedCustomer.email].filter(Boolean).join(" · ") || "No phone or email"}
                  </p>
                  {selectedCustomer.address ? (
                    <p className="text-muted-foreground">{selectedCustomer.address}</p>
                  ) : null}
                  <p className="text-muted-foreground">
                    Outstanding {money(owed[selectedCustomer.id] ?? 0, business.currency)}
                    {creditEnabled
                      ? ` · available ${money(availableCredit(owed[selectedCustomer.id] ?? 0, Number(selectedCustomer.credit_limit ?? 0), maxCreditLimit), business.currency)}`
                      : " · credit is off"}
                  </p>
                </Link>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Remove customer"
                  onClick={() => setCustomerId("")}
                >
                  <XIcon />
                </Button>
              </div>
            ) : null}
            {customerNeedle && customerMatches.length === 0 && !selectedCustomer ? (
              <p className="text-sm text-muted-foreground">No CRM customer matches that search.</p>
            ) : null}
            {customerMatches.length > 0 && !selectedCustomer ? (
              <div className="max-h-40 overflow-y-auto rounded-lg border" role="listbox">
                {customerMatches.map((customer, index) => (
                  <button
                    key={customer.id}
                    id={`pos-customer-option-${customer.id}`}
                    type="button"
                    role="option"
                    aria-selected={index === activeCustomerIndex}
                    className={cn(
                      "block w-full px-3 py-2 text-left text-sm",
                      index === activeCustomerIndex ? "bg-muted" : "hover:bg-muted",
                    )}
                    onMouseEnter={() => setCustomerIndex(index)}
                    onClick={() => chooseCustomer(customer)}
                  >
                    <span className="block">{customer.name}</span>
                    <span className="block text-muted-foreground">
                      {[customer.phone, customer.email, customer.address].filter(Boolean).join(" · ") || "No contact details"}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            <Textarea
              placeholder="Add a customer request, special handling, or internal note…"
              value={notes}
              disabled={!registerOpen}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          <Dialog open={creating} onOpenChange={setCreating}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>New CRM customer</DialogTitle>
                <DialogDescription>Name and phone are required. Address can be added later.</DialogDescription>
              </DialogHeader>
              <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void addCustomer()
                }}
              >
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="pos-customer-name">Name</Label>
                  <Input
                    id="pos-customer-name"
                    required
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="pos-customer-phone">Phone number</Label>
                  <Input
                    id="pos-customer-phone"
                    required
                    value={newPhone}
                    onChange={(event) => setNewPhone(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="pos-customer-address">Address</Label>
                  <Input
                    id="pos-customer-address"
                    value={newAddress}
                    onChange={(event) => setNewAddress(event.target.value)}
                  />
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setCreating(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={busy || newName.trim().length === 0 || newPhone.trim().length === 0}>
                    {busy ? "Saving…" : "Save customer"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <div className="flex gap-2">
            <Select
              value={discountMode}
              items={{ amount: "Amount", percent: "Percent" }}
              onValueChange={(value) => setDiscountMode(value === "percent" ? "percent" : "amount")}
            >
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="amount">Amount</SelectItem>
                <SelectItem value="percent">Percent</SelectItem>
              </SelectContent>
            </Select>
            <Input
              type="number"
              min={0}
              step="0.01"
              placeholder={discountMode === "percent" ? "Discount %" : "Discount"}
              value={discountInput}
              disabled={!registerOpen}
              onChange={(event) => setDiscountInput(event.target.value)}
            />
          </div>

          <div className="flex shrink-0 flex-col gap-3">
          <div className="space-y-3">
            <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Select payment method</div>
            <div className="grid grid-cols-2 gap-2">
              {PAY_METHODS.filter((option) => {
                if (option.id === "cash") return acceptCash
                if (option.id === "card") return acceptCard
                if (option.id === "bank_transfer") return acceptBank
                return creditEnabled && Boolean(customerId)
              }).map((option) => (
                <Button
                  key={option.id}
                  type="button"
                  variant={method === option.id ? "default" : "outline"}
                  disabled={!registerOpen}
                  className={cn("h-auto px-2 py-2 text-xs whitespace-normal")}
                  onClick={() => setMethod(option.id)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>

          {method === "cash" && registerOpen ? (
            <div className="space-y-2">
              <Input
                type="number"
                min={total}
                step="0.01"
                placeholder="Cash received"
                value={tendered}
                onChange={(event) => setTendered(event.target.value)}
              />
              <p className="text-sm text-muted-foreground">Change {money(changeDue, business.currency)}</p>
            </div>
          ) : null}
          {method === "bank_transfer" && registerOpen ? (
            <Input placeholder="Transfer reference" value={transferRef} onValueChange={setTransferRef} />
          ) : null}
          {method === "on_account" && selectedCustomer ? (
            <p className="text-sm text-muted-foreground">
              This sale uses {money(availableCredit(owed[selectedCustomer.id] ?? 0, Number(selectedCustomer.credit_limit ?? 0), maxCreditLimit), business.currency)} of available credit.
            </p>
          ) : null}
          {offline || pendingSales > 0 ? (
            <p className="text-sm text-muted-foreground">
              {offline ? "Offline. " : ""}
              {pendingSales > 0 ? `${pendingSales} sale${pendingSales === 1 ? "" : "s"} waiting to sync.` : "Sales will sync when you reconnect."}
            </p>
          ) : null}
          </div>
        </CardContent>
        <div className="flex shrink-0 flex-col gap-4 px-5 pt-2 pb-5">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums">{money(subtotal, business.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Discount</span>
              <span className="tabular-nums">{money(discount, business.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax {taxRate}%</span>
              <span className="tabular-nums">{money(tax, business.currency)}</span>
            </div>
            <div className="flex justify-between pt-2 text-base font-medium">
              <span>Total due</span>
              <span className="tabular-nums">{money(total, business.currency)}</span>
            </div>
          </div>

          {registerOpen ? (
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                size="lg"
                disabled={busy || cart.length === 0 || (method === "cash" && cashReceived < total)}
                onClick={() => void charge()}
              >
                {busy ? "Charging…" : `Charge ${money(total, business.currency)}`}
              </Button>
            </div>
          ) : (
            <Button nativeButton={false} size="lg" render={<Link href={deskHref(`/app/${businessKey}/pos/register`, pathname)} />}>
              Open register
            </Button>
          )}
        </div>
      </Card>

      <Dialog
        open={imeiProduct !== null}
        onOpenChange={(next) => {
          if (next) return
          setImeiProduct(null)
          setImeiScan("")
          setScanError("")
        }}
      >
        <DialogContent className="sm:max-w-md" initialFocus={imeiScanRef} finalFocus={searchRef}>
          <DialogHeader>
            <DialogTitle>{imeiProduct?.name ?? "Choose IMEI"}</DialogTitle>
            <DialogDescription>Scan or choose the IMEI of the phone being sold.</DialogDescription>
          </DialogHeader>
          <Input
            ref={imeiScanRef}
            aria-label="Scan IMEI"
            value={imeiScan}
            aria-invalid={scanError ? true : undefined}
            onValueChange={(value) => {
              setImeiScan(value)
              setScanError("")
            }}
            placeholder="Scan or type an IMEI"
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !imeiProduct) return
              event.preventDefault()
              const [imei] = parseImeis(imeiScan)
              if (imei && addImeiToCart(imeiProduct, imei)) return
              event.currentTarget.select()
            }}
          />
          {scanError ? (
            <p role="alert" className="text-sm text-destructive">
              {scanError}
            </p>
          ) : null}
          <div className="grid max-h-64 gap-2 overflow-y-auto">
            {imeis
              .filter((unit) => unit.product_id === imeiProduct?.id && unit.location_id === selected?.warehouse_id && unit.imei)
              .map((unit) => (
                <button
                  key={unit.imei}
                  type="button"
                  className="rounded-md border px-3 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    if (imeiProduct && unit.imei) addImeiToCart(imeiProduct, unit.imei)
                  }}
                >
                  {unit.imei}
                </button>
              ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={variantParent !== null} onOpenChange={(next) => { if (!next) setVariantParent(null) }}>
        <DialogContent className="sm:max-w-md" finalFocus={() => imeiScanRef.current ?? searchRef.current}>
          <DialogHeader>
            <DialogTitle>{variantParent?.name ?? "Choose variant"}</DialogTitle>
            <DialogDescription>Select an active variant with stock at this register.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {products
              .filter(
                (item) =>
                  item.parent_id === variantParent?.id &&
                  item.status === "active" &&
                  !blockedHere(item.id) &&
                  (sellBelowZero || (stock.get(item.id) ?? 0) > 0),
              )
              .map((variant) => {
                const onHand = stock.get(variant.id) ?? 0
                const line = cart.find((item) => item.productId === variant.id)
                return (
                  <button
                    key={variant.id}
                    type="button"
                    className="flex items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      addSellable(variant, (line?.quantity ?? 0) + 1)
                      setVariantParent(null)
                    }}
                  >
                    <span>
                      <span className="font-medium">{variant.name}</span>
                      <span className="block text-muted-foreground">
                        {variant.sku}
                        {variant.barcode ? ` · ${variant.barcode}` : ""} · {quantity(onHand)} on hand
                      </span>
                    </span>
                    <span className="tabular-nums">{money(Number(variant.price), business.currency)}</span>
                  </button>
                )
              })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
