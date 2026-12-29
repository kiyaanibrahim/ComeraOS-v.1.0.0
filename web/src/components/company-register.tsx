"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Check, Loader2 } from "lucide-react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { cn } from "cn"

import { CountryPicker } from "@/components/country-picker"
import { RegisterPromo, type FeaturedPlan } from "@/components/register-promo"
import { CompanySetup } from "@/components/setup/company-setup"
import { SetupChecklist, setupChecklist, setupReadyToSell } from "@/components/setup/setup-checklist"
import type { SetupAction, SetupData } from "@/components/setup/model"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { rememberCompanyLocale } from "@/lib/business-locale"
import { defaultCountry } from "@/lib/countries"
import { ensureRetailIndustry, industryOptions, isRetailIndustry } from "@/lib/industries"
import { asRetailCategory, retailCategoryOptions } from "@/lib/retail-category"
import type { RegistryMatch } from "@/lib/business-registry"
import { createClient } from "@/lib/supabase/client"
import { uniqueCompanyMessage } from "@/lib/unique-name"

type RegisterStep = "kind" | "company" | "address" | "plan" | "payment" | "done"

const fillEase = [0.22, 1, 0.36, 1] as const
const planOptions = [
  {
    id: "free",
    code: "free",
    name: "Free",
    detail: "A counter for one business, with no payment.",
    summary: "Start selling without a paid plan.",
    points: ["POS and the order ledger", "A basic product list"],
    tone: "bg-[#0f766e]",
    requiresPayment: false,
  },
  {
    id: "starter",
    code: "core",
    name: "Starter",
    detail: "Counter, products, and stock for one business.",
    summary: "The counter and the stock for one business.",
    points: ["POS and the order ledger", "Products, catalog, and on-hand stock", "Quotations and bill history"],
    tone: "bg-[#1d4ed8]",
    requiresPayment: true,
  },
  {
    id: "complete",
    code: "colony",
    name: "Complete",
    detail: "Buying, customers, and the books for the business.",
    summary: "The whole business, from buying through the books.",
    points: [
      "Everything in Starter",
      "Buying and the shipment tracker",
      "CRM, locations, and customers",
      "Revenue, expenses, capital, accounting, and reporting",
      "Staff and billing",
    ],
    tone: "bg-[#6d28d9]",
    requiresPayment: true,
  },
  {
    id: "owner",
    code: "cosmos",
    name: "Owner",
    detail: "Every business on the account, from one desk.",
    summary: "Every business you own, from one owner desk.",
    points: ["Everything in Complete", "Every business on the account", "Features and plans", "Health and audit", "Users"],
    tone: "bg-[#0369a1]",
    requiresPayment: true,
  },
] as const

function planPriceLabel(price: number, interval: string) {
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: price % 1 === 0 ? 0 : 2,
  }).format(price)
  return `${amount} / ${interval === "year" ? "year" : "month"}`
}
const currencies = { MVR: "MVR · Rufiyaa", USD: "USD · US Dollar" }
const timezones = {
  "Indian/Maldives": "Indian/Maldives",
  "Asia/Dubai": "Asia/Dubai",
  UTC: "UTC",
}
const retailCategoryItems = retailCategoryOptions.map((option) => ({
  value: option.value,
  label: option.label,
}))

type Lookup =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error" }
  | { state: "none" }
  | { state: "matches"; matches: RegistryMatch[] }

function firstStep(): RegisterStep {
  return "kind"
}

function matchingCompanies(matches: RegistryMatch[], query: string) {
  const needle = query.trim().toLowerCase()
  const tokens = needle.split(/\s+/).filter(Boolean)
  return matches
    .filter((match) => {
      const name = match.name.toLowerCase()
      return tokens.every((token) => name.includes(token))
    })
    .sort((left, right) => {
      const leftName = left.name.toLowerCase()
      const rightName = right.name.toLowerCase()
      const leftStarts = leftName.startsWith(needle) ? 0 : 1
      const rightStarts = rightName.startsWith(needle) ? 0 : 1
      return leftStarts - rightStarts || leftName.localeCompare(rightName)
    })
}

function visibleCompanies(matches: RegistryMatch[], query: string) {
  return matchingCompanies(matches, query).slice(0, 3)
}

function mergeCompanies(current: RegistryMatch[], incoming: RegistryMatch[]) {
  const seen = new Set(current.map((match) => `${match.name}|${match.registration_number ?? ""}`))
  const next = [...current]
  for (const match of incoming) {
    const key = `${match.name}|${match.registration_number ?? ""}`
    if (seen.has(key)) continue
    seen.add(key)
    next.push(match)
  }
  return next
}

function stepLabels(kind: "" | "personal" | "company", requiresPayment: boolean) {
  const nameStep = kind === "personal" ? "Name" : "Company"
  return requiresPayment
    ? ["Type", nameStep, "Address", "Plan", "Payment"]
    : ["Type", nameStep, "Address", "Plan"]
}

function stepIndex(step: RegisterStep, requiresPayment: boolean) {
  const order: RegisterStep[] = requiresPayment
    ? ["kind", "company", "address", "plan", "payment"]
    : ["kind", "company", "address", "plan"]
  return order.indexOf(step)
}

async function takenIdentityMessage(name: string, registrationNumber: string | null) {
  const supabase = createClient()
  const taken = await supabase.rpc("company_identity_taken", {
    p_name: name,
    p_registration_number: registrationNumber ?? undefined,
  })
  if (taken.error) return taken.error.message
  const row = taken.data?.[0]
  if (row?.name_taken) return "That company name already exists."
  if (row?.registration_taken) return "That registration number already exists."
  return null
}

function FilledControl({
  tick,
  delay = 0,
  reduceMotion,
  children,
}: {
  tick: number
  delay?: number
  reduceMotion: boolean | null
  children: ReactNode
}) {
  if (!tick || reduceMotion) return children
  return (
    <motion.div
      key={tick}
      initial={{ opacity: 0, y: 5 }}
      animate={{
        opacity: 1,
        y: 0,
        boxShadow: [
          "0 0 0 0px transparent",
          "0 0 0 3px color-mix(in oklab, var(--primary) 38%, transparent)",
          "0 0 0 0px transparent",
        ],
      }}
      transition={{ duration: 0.22, delay, ease: fillEase }}
      className="rounded-lg"
    >
      {children}
    </motion.div>
  )
}

export function CompanyRegister({
  open,
  initialKind,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  initialKind?: "company" | "personal"
  onOpenChange: (open: boolean) => void
  onCreated: (companyId: string) => void
}) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [step, setStep] = useState<RegisterStep>(firstStep())
  const [kind, setKind] = useState<"" | "personal" | "company">("")
  const [company, setCompany] = useState("")
  const [retailCategory, setRetailCategory] = useState("")
  const [entityType, setEntityType] = useState<"" | "company">("")
  const [detectedType, setDetectedType] = useState("")
  const [registryStatus, setRegistryStatus] = useState("")
  const [registrationNumber, setRegistrationNumber] = useState("")
  const [currency, setCurrency] = useState("MVR")
  const [timezone, setTimezone] = useState("Indian/Maldives")
  const [atoll, setAtoll] = useState("")
  const [island, setIsland] = useState("")
  const [postalCode, setPostalCode] = useState("")
  const [country, setCountry] = useState(defaultCountry)
  const [addressLine1, setAddressLine1] = useState("")
  const [addressLine2, setAddressLine2] = useState("")
  const [businessPhone, setBusinessPhone] = useState("")
  const [businessEmail, setBusinessEmail] = useState("")
  const [website, setWebsite] = useState("")
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" })
  const [registryMatches, setRegistryMatches] = useState<RegistryMatch[]>([])
  const registryMatchesRef = useRef<RegistryMatch[]>([])
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [setupData, setSetupData] = useState<SetupData | null>(null)
  const [setupAction, setSetupAction] = useState<SetupAction | null>(null)
  const [plan, setPlan] = useState<(typeof planOptions)[number]["id"]>("free")
  const [planPrices, setPlanPrices] = useState<Record<string, string>>({})
  const [planAmounts, setPlanAmounts] = useState<Record<string, number>>({})
  const [cardName, setCardName] = useState("")
  const [cardNumber, setCardNumber] = useState("")
  const [cardExpiry, setCardExpiry] = useState("")
  const [cardCvc, setCardCvc] = useState("")
  const [fillTick, setFillTick] = useState(0)
  const manualEntity = useRef(false)
  const registryNumber = useRef(false)
  const appliedName = useRef("")

  useEffect(() => {
    if (!open) return
    setStep(firstStep())
    setKind(initialKind ?? "")
    setCompany("")
    setRetailCategory("")
    setEntityType("")
    setDetectedType("")
    setRegistryStatus("")
    manualEntity.current = false
    registryNumber.current = false
    appliedName.current = ""
    setRegistrationNumber("")
    setCurrency("MVR")
    setTimezone("Indian/Maldives")
    setAtoll("")
    setIsland("")
    setPostalCode("")
    setCountry(defaultCountry)
    setAddressLine1("")
    setAddressLine2("")
    setBusinessPhone("")
    setBusinessEmail("")
    setWebsite("")
    setLookup({ state: "idle" })
    registryMatchesRef.current = []
    setRegistryMatches([])
    setPending(false)
    setMessage(null)
    setCreatedId(null)
    setSetupData(null)
    setSetupAction(null)
    setPlan("free")
    setCardName("")
    setCardNumber("")
    setCardExpiry("")
    setCardCvc("")
    setFillTick(0)
  }, [open, initialKind])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const supabase = createClient()
    void supabase.from("plans").select("code, price, interval").eq("active", true).then(({ data }) => {
      if (cancelled || !data) return
      setPlanPrices(Object.fromEntries(data.map((row) => [row.code, planPriceLabel(Number(row.price), row.interval)])))
      setPlanAmounts(Object.fromEntries(data.map((row) => [row.code, Number(row.price)])))
    })
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (step !== "company" || kind !== "company") return
    const query = company.trim()
    if (query.length < 3 || query === appliedName.current) return
    let cancelled = false
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void (async () => {
        setLookup({ state: "loading" })
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const response = await fetch(`/api/business-registry/search?q=${encodeURIComponent(query)}`, {
              signal: controller.signal,
            })
            const body = (await response.json()) as {
              error?: string
              data?: { result_type: string; results?: RegistryMatch[] }
            }
            if (cancelled) return
            if (!response.ok || !body.data) {
              if (attempt === 0) continue
              if (matchingCompanies(registryMatchesRef.current, query).length > 0) {
                setLookup({ state: "matches", matches: registryMatchesRef.current })
                return
              }
              setLookup({ state: "error" })
              return
            }
            if (body.data.result_type === "none" || !body.data.results?.length) {
              if (matchingCompanies(registryMatchesRef.current, query).length > 0) {
                setLookup({ state: "matches", matches: registryMatchesRef.current })
                return
              }
              registryMatchesRef.current = []
              setRegistryMatches([])
              setLookup({ state: "none" })
              return
            }
            const results = body.data.results.filter((match) => match.entity_type === "company")
            if (results.length === 0) {
              if (matchingCompanies(registryMatchesRef.current, query).length > 0) {
                setLookup({ state: "matches", matches: registryMatchesRef.current })
                return
              }
              registryMatchesRef.current = []
              setRegistryMatches([])
              setLookup({ state: "none" })
              return
            }
            const merged = mergeCompanies(registryMatchesRef.current, results)
            registryMatchesRef.current = merged
            setRegistryMatches(merged)
            setLookup({ state: "matches", matches: merged })
            return
          } catch {
            if (cancelled || controller.signal.aborted) return
            if (attempt === 0) continue
            if (matchingCompanies(registryMatchesRef.current, query).length > 0) {
              setLookup({ state: "matches", matches: registryMatchesRef.current })
              return
            }
            setLookup({ state: "error" })
          }
        }
      })()
    }, 800)
    return () => {
      cancelled = true
      controller.abort()
      clearTimeout(timer)
    }
  }, [company, step, kind])

  async function applyRegistry(match: RegistryMatch) {
    if (pending) return
    setPending(true)
    setMessage(null)
    const takenMessage = await takenIdentityMessage(match.name, match.registration_number)
    setPending(false)
    if (takenMessage) {
      setMessage(takenMessage)
      return
    }
    manualEntity.current = false
    appliedName.current = match.name
    registryMatchesRef.current = []
    setRegistryMatches([])
    setCompany(match.name)
    setDetectedType(match.type)
    setEntityType(match.entity_type ?? "")
    setRegistryStatus(match.status.slice(0, 40))
    if (match.registration_number) {
      registryNumber.current = true
      setRegistrationNumber(match.registration_number.slice(0, 40))
    }
    setLookup({ state: "idle" })
    setFillTick((tick) => tick + 1)
  }

  function optionalText(value: string) {
    const trimmed = value.trim()
    if (!trimmed) return null
    return trimmed.length <= 40 ? trimmed : trimmed
  }

  function registrationError() {
    const registration = registrationNumber.trim()
    if (kind === "company" && (registration.length > 40 || (registryStatus.trim() && registryStatus.trim().length > 40))) {
      return "Registration details must be 40 characters or fewer."
    }
    return null
  }

  async function save() {
    const companyName = company.trim()
    if (!companyName) {
      setMessage(kind === "personal" ? "Name is required." : "Company name is required.")
      setStep("company")
      return
    }
    const detailsError = registrationError()
    if (detailsError) {
      setMessage(detailsError)
      setStep("company")
      return
    }
    if (isRetailIndustry(industryOptions[0].label) && !retailCategory) {
      setMessage("Choose a retail category.")
      setStep("company")
      return
    }
    if (kind !== "personal" && kind !== "company") {
      setMessage("Choose a company or an independent business.")
      setStep("kind")
      return
    }
    setPending(true)
    setMessage(null)
    const supabase = createClient()
    const { data: auth } = await supabase.auth.getUser()
    const user = auth.user
    if (!user) {
      setPending(false)
      setMessage("Sign in before continuing.")
      return
    }
    const takenMessage = await takenIdentityMessage(
      companyName,
      kind === "company" ? optionalText(registrationNumber) : null
    )
    if (takenMessage) {
      setPending(false)
      setMessage(takenMessage)
      setStep("company")
      return
    }
    const planCode = planOptions.find((option) => option.id === plan)?.code ?? "core"
    const chosenPlan = await supabase.from("plans").select("id").eq("code", planCode).eq("active", true).maybeSingle()
    if (chosenPlan.error || !chosenPlan.data) {
      setPending(false)
      setMessage(chosenPlan.error?.message ?? "Couldn't save the plan.")
      return
    }
    const created = await supabase
      .from("companies")
      .insert({
        name: companyName,
        owner_id: user.id,
        kind,
        plan_id: chosenPlan.data.id,
        entity_type: kind === "company" ? entityType || null : null,
        registry_status: kind === "company" ? optionalText(registryStatus) : null,
        registration_number: kind === "company" ? optionalText(registrationNumber) : null,
        retail_category: asRetailCategory(retailCategory),
      })
      .select("id")
      .single()
    if (created.error || !created.data) {
      setPending(false)
      setMessage(created.error ? uniqueCompanyMessage(created.error) : (kind === "personal" ? "Couldn't add the independent business." : "Couldn't add the company."))
      return
    }
    const companyId = created.data.id
    rememberCompanyLocale(companyId, { timezone, currency })
    const industry = await ensureRetailIndustry(supabase, companyId)
    setPending(false)
    if (industry.error || !industry.id) {
      setMessage(industry.error ?? "Couldn't save the retail industry.")
      return
    }
    onCreated(companyId)
    onOpenChange(false)
  }

  async function onContinue() {
    if (pending) return
    if (step === "kind") {
      if (kind !== "personal" && kind !== "company") {
        setMessage("Choose a company or an independent business.")
        return
      }
      setMessage(null)
      setStep("company")
      return
    }
    if (step === "company") {
      if (!company.trim()) {
        setMessage(kind === "personal" ? "Name is required." : "Company name is required.")
        return
      }
      const detailsError = registrationError()
      if (detailsError) {
        setMessage(detailsError)
        return
      }
      if (isRetailIndustry(industryOptions[0].label) && !retailCategory) {
        setMessage("Choose a retail category.")
        return
      }
      setPending(true)
      const takenMessage = await takenIdentityMessage(
        company.trim(),
        kind === "company" ? optionalText(registrationNumber) : null
      )
      setPending(false)
      if (takenMessage) {
        setMessage(takenMessage)
        return
      }
      setMessage(null)
      setStep("address")
      return
    }
    if (step === "address") {
      setMessage(null)
      setStep("plan")
      return
    }
    if (step === "plan") {
      setMessage(null)
      if (planOptions.find((option) => option.id === plan)?.requiresPayment) {
        setStep("payment")
        return
      }
      void save()
      return
    }
    if (step === "payment") void save()
  }

  function onBack() {
    if (pending || step === "done") return
    if (step === "company") setStep("kind")
    if (step === "address") setStep("company")
    if (step === "plan") setStep("address")
    if (step === "payment") setStep("plan")
    setMessage(null)
  }

  function startSelling() {
    const slug = setupData?.businesses[0]?.slug
    if (!slug) return
    onOpenChange(false)
    router.push(`/app/${slug}/pos`)
  }

  const selectedPlan = planOptions.find((option) => option.id === plan) ?? planOptions[0]
  const featuredPlan: FeaturedPlan | null = step === "plan" || step === "payment"
    ? {
        name: selectedPlan.name,
        price: planPrices[selectedPlan.code] ?? "$0 / month",
        summary: selectedPlan.summary,
        points: selectedPlan.points,
        tone: selectedPlan.tone,
      }
    : null
  const checklist = setupChecklist(setupData)
  const readyToSell = setupReadyToSell(checklist)
  const labels = stepLabels(kind, selectedPlan.requiresPayment)
  const activeIndex = stepIndex(step, selectedPlan.requiresPayment)
  const lastStep = step === "payment" || (step === "plan" && !selectedPlan.requiresPayment)
  const showBack = step !== "kind" && step !== "done"
  const description =
    step === "kind"
      ? "Choose a business under a company, or a standalone business."
      : step === "company"
        ? kind === "personal"
          ? "Name this independent business. Its first business uses the retail point of sale."
          : "The registry names the company. Its first business uses the retail point of sale."
        : step === "address"
            ? "Add the place this business operates from."
            : step === "plan"
              ? "Choose a plan for this business."
              : step === "payment"
                ? "Confirm payment for this plan."
                : readyToSell
                  ? "You can start selling."
                  : "Set up a business to start selling."

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[min(760px,90dvh)] max-h-[90dvh] w-[min(1120px,calc(100vw-2rem))] max-w-[min(1120px,calc(100vw-2rem))] gap-0 overflow-hidden p-0 sm:max-w-[min(1120px,calc(100vw-2rem))]"
        closeClassName="top-7 right-8"
      >
        <div className={cn("flex h-full min-h-0 w-full", step === "done" && "flex-col md:flex-row")}>
          <RegisterPromo
            active={open}
            plan={featuredPlan}
            preview={step === "done" && createdId ? (
              <CompanySetup
                companyId={createdId}
                embedded
                onDataChange={setSetupData}
                requestedAction={setupAction}
                onRequestedActionHandled={() => setSetupAction(null)}
              />
            ) : null}
          />
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col md:w-[42%] md:flex-none">
            <div className="min-h-0 flex-1 overflow-y-auto">
            <div className={cn("flex min-h-full flex-col px-8 pt-20", step === "done" ? (readyToSell ? "justify-start pb-36 md:pb-20" : "justify-start pb-8") : "justify-center pb-36 md:pb-20")}>
            <div className={cn("mx-auto flex w-full flex-col", step === "done" ? "max-w-none" : "max-w-sm [&_[data-slot=input]]:h-9 [&_[data-slot=input]]:border-foreground/15 [&_[data-slot=input]]:bg-muted")}>
              <DialogHeader className="items-center gap-2 text-center">
                <DialogTitle className="w-full text-center text-xl">{step === "done" ? "Your company is ready" : "Create your workspace"}</DialogTitle>
                <DialogDescription className="w-full text-center">{description}</DialogDescription>
              </DialogHeader>
            {step === "done" ? (
              <div className="pt-8">
                <SetupChecklist items={checklist} onSelect={setSetupAction} />
              </div>
            ) : (
            <DialogHeader className="gap-3 pt-8 text-center">
                <ol className="flex w-full items-start" aria-label="Workspace steps">
                  {labels.map((label, index) => {
                    const current = index === activeIndex
                    const complete = index < activeIndex
                    return (
                      <li key={label} className="flex min-w-0 flex-1 flex-col items-center">
                        <div className="flex w-full items-center">
                          <span
                            className={cn(
                              "h-px flex-1",
                              index === 0 ? "bg-transparent" : complete || current ? "bg-foreground/55" : "bg-foreground/20"
                            )}
                          />
                          <span
                            aria-current={current ? "step" : undefined}
                            className={cn(
                              "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium",
                              current && "bg-primary text-primary-foreground ring-4 ring-primary/20",
                              complete && "bg-primary/80 text-primary-foreground",
                              !current && !complete && "border border-foreground/20 text-muted-foreground"
                            )}
                          >
                            {complete ? <Check className="size-3.5" aria-hidden /> : index + 1}
                          </span>
                          <span
                            className={cn(
                              "h-px flex-1",
                              index === labels.length - 1 ? "bg-transparent" : complete ? "bg-foreground/55" : "bg-foreground/20"
                            )}
                          />
                        </div>
                        <span
                          className={cn(
                            "mt-1.5 max-w-full truncate px-0.5 text-center text-[11px] leading-4",
                            current ? "font-medium text-foreground" : "text-muted-foreground"
                          )}
                        >
                          {label}
                        </span>
                      </li>
                    )
                  })}
                </ol>
            </DialogHeader>
            )}
            {step === "done" ? null : (
            <div className="pt-8">
              <FieldGroup>
                {step === "kind" ? (
                  <div className="grid gap-3">
                    <Button
                      type="button"
                      variant={kind === "company" ? "default" : "outline"}
                      className="h-auto flex-col items-start gap-1 whitespace-normal px-3 py-3 text-left"
                      onClick={() => {
                        setKind("company")
                        setMessage(null)
                      }}
                    >
                      <span>Business under a company</span>
                      <span className="text-xs font-normal opacity-80">Set up an incorporated company with one or more businesses operating under it.</span>
                    </Button>
                    <Button
                      type="button"
                      variant={kind === "personal" ? "default" : "outline"}
                      className="h-auto flex-col items-start gap-1 whitespace-normal px-3 py-3 text-left"
                      onClick={() => {
                        setKind("personal")
                        setLookup({ state: "idle" })
                        registryMatchesRef.current = []
                        setRegistryMatches([])
                        setMessage(null)
                      }}
                    >
                      <span>Standalone business</span>
                      <span className="text-xs font-normal opacity-80">Set up a business that operates without an incorporated company.</span>
                    </Button>
                  </div>
                ) : null}
                {step === "company" ? (
                  <>
                    <Field>
                      <FieldLabel htmlFor="register-company">{kind === "personal" ? "Name" : "Company name"}</FieldLabel>
                      <FilledControl tick={fillTick} reduceMotion={reduceMotion}>
                        <div className="relative">
                          <Input
                            id="register-company"
                            value={company}
                            autoComplete="organization"
                            aria-busy={kind === "company" && lookup.state === "loading"}
                            className={kind === "company" && lookup.state === "loading" ? "pr-9" : undefined}
                            onValueChange={(value) => {
                              manualEntity.current = false
                              appliedName.current = ""
                              setCompany(value)
                              setEntityType("")
                              setDetectedType("")
                              setRegistryStatus("")
                              if (registryNumber.current) {
                                registryNumber.current = false
                                setRegistrationNumber("")
                              }
                              setMessage(null)
                              if (kind === "company" && value.trim().length >= 3) setLookup({ state: "loading" })
                              else {
                                registryMatchesRef.current = []
                                setRegistryMatches([])
                                setLookup({ state: "idle" })
                              }
                            }}
                          />
                          {kind === "company" && lookup.state === "loading" ? (
                            <Loader2
                              className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
                              aria-hidden
                            />
                          ) : null}
                        </div>
                      </FilledControl>
                    </Field>
                    {kind === "personal" ? <p className="text-sm text-muted-foreground">Your name or the trading name.</p> : null}
                    {kind === "company" && lookup.state === "loading" && visibleCompanies(registryMatches, company).length === 0 ? (
                      <p className="text-sm text-muted-foreground" role="status">Checking the Maldives Business Registry…</p>
                    ) : null}
                    {kind === "company" && lookup.state === "error" ? (
                      <p role="alert" className="text-sm text-muted-foreground">Registry lookup unavailable. You can continue with the name you typed.</p>
                    ) : null}
                    {kind === "company" && lookup.state === "none" && visibleCompanies(registryMatches, company).length === 0 ? (
                      <p className="text-sm text-muted-foreground">No company match in the Maldives Business Registry. You can continue with the name you typed.</p>
                    ) : null}
                    <AnimatePresence initial={false}>
                    {kind === "company" && visibleCompanies(registryMatches, company).length > 0 ? (
                      <motion.div
                        key="registry-matches"
                        initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.18, ease: fillEase }}
                        className="flex flex-col gap-2 overflow-hidden"
                      >
                        <p className="text-sm text-muted-foreground">
                          {(() => {
                            const total = matchingCompanies(registryMatches, company).length
                            const shown = Math.min(total, 3)
                            if (total > shown) return `${shown} of ${total} matches in the Maldives Business Registry`
                            return `${shown === 1 ? "1 match" : `${shown} matches`} in the Maldives Business Registry`
                          })()}
                        </p>
                        <div className="flex flex-col gap-2 overflow-hidden">
                          <AnimatePresence initial={false} mode="popLayout">
                            {visibleCompanies(registryMatches, company).map((match) => (
                              <motion.div
                                key={`${match.name}-${match.registration_number ?? match.type}`}
                                layout={!reduceMotion}
                                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
                                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                className="flex items-start justify-between gap-3"
                              >
                                <div>
                                  <p className="text-sm font-medium">{match.name}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {[match.type, match.registration_number, match.status].filter(Boolean).join(" · ")}
                                  </p>
                                </div>
                                <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => void applyRegistry(match)}>Use this</Button>
                              </motion.div>
                            ))}
                          </AnimatePresence>
                        </div>
                      </motion.div>
                    ) : null}
                    </AnimatePresence>
                    <Field>
                      <FieldLabel htmlFor="register-industry">Industry</FieldLabel>
                      <Input id="register-industry" className="h-9" value={industryOptions[0].label} readOnly />
                    </Field>
                    {isRetailIndustry(industryOptions[0].label) ? (
                      <Field>
                        <FieldLabel htmlFor="register-category">Category</FieldLabel>
                        <Select
                          value={retailCategory}
                          items={retailCategoryItems}
                          onValueChange={(value) => {
                            setRetailCategory(value ?? "")
                            setMessage(null)
                          }}
                        >
                          <SelectTrigger id="register-category" className="h-9 w-full">
                            <SelectValue placeholder="Choose a category" />
                          </SelectTrigger>
                          <SelectContent align="start" alignItemWithTrigger={false}>
                            {retailCategoryOptions.map((option) => (
                              <SelectItem key={`category-${option.value}`} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    ) : null}
                    <div className="grid gap-3 sm:grid-cols-2">
                      {kind === "company" ? (
                        <>
                          <Field>
                            <FieldLabel htmlFor="register-entity">Entity type</FieldLabel>
                            <FilledControl tick={fillTick} delay={0.04} reduceMotion={reduceMotion}>
                            <Select
                              value={entityType === "company" ? "company" : detectedType && detectedType.toLowerCase() !== "company" ? "detected" : "later"}
                              items={{
                                later: "Choose later",
                                company: "Company",
                                ...(detectedType && detectedType.toLowerCase() !== "company" ? { detected: detectedType } : {}),
                              }}
                              onValueChange={(value) => {
                                manualEntity.current = true
                                if (value === "company") {
                                  setEntityType("company")
                                  setDetectedType("")
                                  return
                                }
                                if (value === "detected") return
                                setEntityType("")
                                setDetectedType("")
                              }}
                            >
                              <SelectTrigger id="register-entity" className="h-9 w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent align="start" alignItemWithTrigger={false}>
                                <SelectItem value="later">Choose later</SelectItem>
                                <SelectItem value="company">Company</SelectItem>
                                {detectedType && detectedType.toLowerCase() !== "company" ? (
                                  <SelectItem value="detected">{detectedType}</SelectItem>
                                ) : null}
                              </SelectContent>
                            </Select>
                            </FilledControl>
                          </Field>
                          <Field>
                            <FieldLabel htmlFor="register-number">Registration number</FieldLabel>
                            <FilledControl tick={fillTick} delay={0.08} reduceMotion={reduceMotion}>
                            <Input
                              id="register-number"
                              value={registrationNumber}
                              onValueChange={(value) => {
                                registryNumber.current = false
                                setRegistrationNumber(value)
                                setMessage(null)
                              }}
                            />
                            </FilledControl>
                          </Field>
                        </>
                      ) : null}
                      <Field>
                        <FieldLabel htmlFor="register-currency">Currency</FieldLabel>
                        <Select
                          value={currency}
                          items={currencies}
                          onValueChange={(value) => setCurrency(value ?? "MVR")}
                        >
                          <SelectTrigger id="register-currency" className="h-9 w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent align="start" alignItemWithTrigger={false}>
                            {Object.entries(currencies).map(([value, label]) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-timezone">Time zone</FieldLabel>
                        <Select
                          value={timezone}
                          items={timezones}
                          onValueChange={(value) => setTimezone(value ?? "Indian/Maldives")}
                        >
                          <SelectTrigger id="register-timezone" className="h-9 w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent align="start" alignItemWithTrigger={false}>
                            {Object.entries(timezones).map(([value, label]) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    </div>
                  </>
                ) : null}
                {step === "address" ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor="register-atoll">Atoll</FieldLabel>
                        <Input id="register-atoll" value={atoll} onValueChange={setAtoll} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-island">Island or city</FieldLabel>
                        <Input id="register-island" value={island} onValueChange={setIsland} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-postal">ZIP / postal code</FieldLabel>
                        <Input id="register-postal" value={postalCode} onValueChange={setPostalCode} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-country">Country</FieldLabel>
                        <CountryPicker id="register-country" value={country} onValueChange={setCountry} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-line-1">Address line 1</FieldLabel>
                        <Input id="register-line-1" value={addressLine1} onValueChange={setAddressLine1} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-line-2">Address line 2</FieldLabel>
                        <Input id="register-line-2" value={addressLine2} onValueChange={setAddressLine2} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-business-phone">Business mobile</FieldLabel>
                        <Input id="register-business-phone" value={businessPhone} onValueChange={setBusinessPhone} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-business-email">Business email</FieldLabel>
                        <Input id="register-business-email" value={businessEmail} onValueChange={setBusinessEmail} />
                      </Field>
                    </div>
                    <Field>
                      <FieldLabel htmlFor="register-website">Website</FieldLabel>
                      <Input id="register-website" value={website} onValueChange={setWebsite} />
                    </Field>
                  </>
                ) : null}
                {step === "plan" ? (
                  <div className="grid gap-2">
                    {planOptions.map((option) => {
                      const selected = plan === option.id
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={selected}
                          className={cn(
                            "rounded-lg border px-3 py-3 text-left transition-colors",
                            selected ? "border-foreground/40 bg-muted" : "border-foreground/15 hover:bg-muted/60"
                          )}
                          onClick={() => {
                            setPlan(option.id)
                            setMessage(null)
                          }}
                        >
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="text-sm font-medium">{option.name}</span>
                            <span className="shrink-0 text-sm tabular-nums">{planPrices[option.code] ?? "$0 / month"}</span>
                          </span>
                          <span className="mt-1 block text-xs text-muted-foreground">{option.detail}</span>
                        </button>
                      )
                    })}
                    <div className="mt-2 rounded-lg border border-foreground/15 px-3 py-3 md:hidden">
                      <p className="text-sm font-medium">{selectedPlan.name}</p>
                      <p className="mt-1 text-sm tabular-nums">{planPrices[selectedPlan.code] ?? "$0 / month"}</p>
                      <ul className="mt-3 flex flex-col gap-2">
                        {selectedPlan.points.map((point) => (
                          <li key={point} className="flex items-start gap-2 text-xs text-muted-foreground">
                            <Check className="mt-0.5 size-3.5 shrink-0" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : null}
                {step === "payment" ? (
                  <div className="flex flex-col gap-4">
                    <div className="rounded-lg border border-foreground/15 px-3 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm font-medium">{selectedPlan.name}</span>
                        <span className="text-sm tabular-nums">{planPrices[selectedPlan.code] ?? "$0 / month"}</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {(planAmounts[selectedPlan.code] ?? 0) === 0 ? "Nothing is due today." : "Due today."}
                      </p>
                    </div>
                    <Field>
                      <FieldLabel htmlFor="register-card-name">Name on card</FieldLabel>
                      <Input id="register-card-name" value={cardName} autoComplete="cc-name" onValueChange={setCardName} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="register-card-number">Card number</FieldLabel>
                      <Input id="register-card-number" value={cardNumber} inputMode="numeric" autoComplete="cc-number" onValueChange={setCardNumber} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field>
                        <FieldLabel htmlFor="register-card-expiry">Expiry</FieldLabel>
                        <Input id="register-card-expiry" value={cardExpiry} placeholder="MM/YY" autoComplete="cc-exp" onValueChange={setCardExpiry} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="register-card-cvc">CVC</FieldLabel>
                        <Input id="register-card-cvc" value={cardCvc} inputMode="numeric" autoComplete="cc-csc" onValueChange={setCardCvc} />
                      </Field>
                    </div>
                  </div>
                ) : null}
                {message ? <p role="alert" className="text-center text-sm text-destructive">{message}</p> : null}
              </FieldGroup>
            </div>
            )}
            </div>
            </div>
            </div>
            {step === "done" && !readyToSell ? null : (
            <DialogFooter className="absolute inset-x-0 bottom-0 mx-0 mb-0 justify-between gap-3 rounded-none border-t bg-transparent p-4 sm:justify-between">
              {step === "done" ? (
                <Button type="button" className="w-full" onClick={startSelling}>
                  Start selling
                </Button>
              ) : (
                <>
                  {showBack ? (
                    <Button type="button" variant="outline" disabled={pending} onClick={onBack}>
                      Back
                    </Button>
                  ) : <span />}
                  <Button type="button" disabled={pending} onClick={() => void onContinue()}>
                    {pending ? "Saving…" : lastStep ? (kind === "personal" ? "Create independent business" : "Create company") : "Next"}
                  </Button>
                </>
              )}
            </DialogFooter>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
