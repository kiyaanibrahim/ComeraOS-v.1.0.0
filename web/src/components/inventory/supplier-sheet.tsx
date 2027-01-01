"use client"

import { useEffect, useState } from "react"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/sonner"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { formatInZone } from "@/lib/zoned-time"

export type SupplierRecord = {
  id: string
  name: string
  phone: string | null
  email: string | null
  tax_number: string | null
  note: string | null
  contact_name: string | null
  contact_job_title: string | null
  address_line1: string | null
  address_line2: string | null
  city: string | null
  state: string | null
  country: string | null
  postcode: string | null
  created_at: string
  created_by: string | null
}

type Draft = {
  name: string
  tax_number: string
  note: string
  contact_name: string
  contact_job_title: string
  email: string
  phone: string
  address_line1: string
  address_line2: string
  city: string
  state: string
  country: string
  postcode: string
}

const emptyDraft: Draft = {
  name: "",
  tax_number: "",
  note: "",
  contact_name: "",
  contact_job_title: "",
  email: "",
  phone: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  country: "",
  postcode: "",
}

function draftFrom(supplier: SupplierRecord | null): Draft {
  if (!supplier) return emptyDraft
  return {
    name: supplier.name,
    tax_number: supplier.tax_number ?? "",
    note: supplier.note ?? "",
    contact_name: supplier.contact_name ?? "",
    contact_job_title: supplier.contact_job_title ?? "",
    email: supplier.email ?? "",
    phone: supplier.phone ?? "",
    address_line1: supplier.address_line1 ?? "",
    address_line2: supplier.address_line2 ?? "",
    city: supplier.city ?? "",
    state: supplier.state ?? "",
    country: supplier.country ?? "",
    postcode: supplier.postcode ?? "",
  }
}

function blank(value: string) {
  const next = value.trim()
  return next ? next : null
}

function payload(draft: Draft) {
  return {
    name: draft.name.trim(),
    tax_number: blank(draft.tax_number),
    note: blank(draft.note),
    contact_name: blank(draft.contact_name),
    contact_job_title: blank(draft.contact_job_title),
    email: blank(draft.email),
    phone: blank(draft.phone),
    address_line1: blank(draft.address_line1),
    address_line2: blank(draft.address_line2),
    city: blank(draft.city),
    state: blank(draft.state),
    country: blank(draft.country),
    postcode: blank(draft.postcode),
  }
}

function Field({
  id,
  label,
  optional,
  value,
  disabled,
  onChange,
}: {
  id: string
  label: string
  optional?: boolean
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {label}
        {optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
      </Label>
      <Input id={id} value={value} disabled={disabled} onValueChange={onChange} />
    </div>
  )
}

export function SupplierSheet({
  business,
  supabase,
  supplier,
  creating,
  canManage,
  onOpenChange,
  onSaved,
}: {
  business: BusinessRecord
  supabase: FlowClient
  supplier: SupplierRecord | null
  creating: boolean
  canManage: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => Promise<void>
}) {
  const open = creating || supplier !== null
  const [draft, setDraft] = useState<Draft>(() => draftFrom(supplier))
  const [creator, setCreator] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!supplier?.created_by) return
    let cancelled = false
    void supabase
      .from("profiles_directory")
      .select("display_name, email")
      .eq("id", supplier.created_by)
      .maybeSingle()
      .then((result) => {
        if (cancelled) return
        if (result.error) toast.error(result.error.message)
        setCreator(result.data?.display_name || result.data?.email || null)
      })
    return () => {
      cancelled = true
    }
  }, [supplier?.created_by, supabase])

  function setField<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  async function save() {
    if (!draft.name.trim()) {
      toast.error("Enter a supplier name.")
      return
    }
    setPending(true)
    const values = payload(draft)
    const result = creating
      ? await supabase.from("suppliers").insert({ business_id: business.id, ...values })
      : supplier
        ? await supabase.from("suppliers").update(values).eq("id", supplier.id).eq("business_id", business.id)
        : { error: { message: "Supplier is missing." } }
    setPending(false)
    if (result.error) {
      toast.error(result.error.message)
      return
    }
    toast.success(creating ? "Supplier added." : "Supplier saved.")
    await onSaved()
    onOpenChange(false)
  }

  const createdOn = supplier
    ? formatInZone(supplier.created_at, business.timezone, { day: "numeric", month: "short" })
    : null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        overlayClassName="top-12! bottom-0! h-auto! max-h-none!"
        className="top-12! bottom-0! h-auto! max-h-none! w-full gap-0 overflow-hidden sm:max-w-2xl data-[side=right]:sm:max-w-2xl"
        style={{ maxHeight: "none", height: "auto" }}
      >
        <SheetHeader className="shrink-0 border-b">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <SheetTitle className="text-xl">{creating ? "New supplier" : supplier?.name ?? "Supplier"}</SheetTitle>
              <SheetDescription>
                {creating
                  ? "Save the supplier, contact, and address."
                  : [supplier?.phone, createdOn, creator].filter(Boolean).join(" · ") || "Supplier details"}
              </SheetDescription>
            </div>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={() => onOpenChange(false)}>
              <XIcon />
            </Button>
          </div>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-4 py-4">
          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader className="border-b">
                <CardTitle>Supplier</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="supplier-name" label="Name" value={draft.name} disabled={!canManage} onChange={(value) => setField("name", value)} />
                  <Field id="supplier-tax" label="Tax number" optional value={draft.tax_number} disabled={!canManage} onChange={(value) => setField("tax_number", value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="supplier-note">
                    Note
                    <span className="font-normal text-muted-foreground"> (optional)</span>
                  </Label>
                  <Textarea
                    id="supplier-note"
                    value={draft.note}
                    disabled={!canManage}
                    onChange={(event) => setField("note", event.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b">
                <CardTitle>Contact person</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="supplier-contact-name" label="Name" value={draft.contact_name} disabled={!canManage} onChange={(value) => setField("contact_name", value)} />
                  <Field id="supplier-contact-title" label="Job title" value={draft.contact_job_title} disabled={!canManage} onChange={(value) => setField("contact_job_title", value)} />
                  <div className="grid gap-1.5">
                    <Field id="supplier-email" label="Email" value={draft.email} disabled={!canManage} onChange={(value) => setField("email", value)} />
                    <p className="text-xs text-muted-foreground">Separate more than one with commas.</p>
                  </div>
                  <Field id="supplier-mobile" label="Mobile" value={draft.phone} disabled={!canManage} onChange={(value) => setField("phone", value)} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b">
                <CardTitle>Address</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <Field id="supplier-address-1" label="Address line 1" value={draft.address_line1} disabled={!canManage} onChange={(value) => setField("address_line1", value)} />
                <Field id="supplier-address-2" label="Address line 2" value={draft.address_line2} disabled={!canManage} onChange={(value) => setField("address_line2", value)} />
                <Field id="supplier-city" label="City" value={draft.city} disabled={!canManage} onChange={(value) => setField("city", value)} />
                <Field id="supplier-state" label="State" value={draft.state} disabled={!canManage} onChange={(value) => setField("state", value)} />
                <Field id="supplier-country" label="Country" value={draft.country} disabled={!canManage} onChange={(value) => setField("country", value)} />
                <Field id="supplier-postcode" label="Postcode" value={draft.postcode} disabled={!canManage} onChange={(value) => setField("postcode", value)} />
              </CardContent>
            </Card>
          </div>
        </div>
        {canManage ? (
          <SheetFooter className="shrink-0 border-t sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={pending} onClick={() => void save()}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
