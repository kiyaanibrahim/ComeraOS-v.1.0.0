"use client"

import { useCallback, useEffect, useState } from "react"
import { ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { TableSkeleton, useListReady } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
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
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { useBusiness } from "@/lib/flow/use-business"

type TaxKind = "percent" | "fixed"

type TaxRecord = {
  id: string
  name: string
  code: string
  rate: number
  rateKind: TaxKind
  defaultForNew: boolean
}

type Draft = {
  id: string | null
  name: string
  code: string
  rate: string
  rateKind: TaxKind
  defaultForNew: boolean
}

const emptyDraft: Draft = { id: null, name: "", code: "", rate: "0", rateKind: "percent", defaultForNew: false }

export function TaxesDesk({ businessKey }: { businessKey: string }) {
  const { supabase, business, ready } = useBusiness(businessKey)
  const { ready: listReady, markReady } = useListReady(business?.id)
  const canManage = useCanManage(supabase, business?.id ?? null)
  const [taxes, setTaxes] = useState<TaxRecord[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [taxId, setTaxId] = useState("")
  const [taxRate, setTaxRate] = useState("0")
  const [savingRegistration, setSavingRegistration] = useState(false)

  const load = useCallback(async () => {
    if (!business) return
    const [{ data, error }, settings] = await Promise.all([
      supabase
        .from("business_taxes")
        .select("id, name, code, rate, rate_kind, default_for_new, position")
        .eq("business_id", business.id)
        .order("position")
        .order("name"),
      supabase.from("business_settings").select("tax_id, tax_rate").eq("business_id", business.id).maybeSingle(),
    ])
    if (error || settings.error) {
      toast.error(error?.message ?? settings.error?.message ?? "Couldn't load taxes.")
      return
    }
    setTaxId(settings.data?.tax_id ?? "")
    setTaxRate(String(settings.data?.tax_rate ?? 0))
    setTaxes(
      (data ?? []).map((tax) => ({
        id: tax.id,
        name: tax.name,
        code: tax.code,
        rate: Number(tax.rate),
        rateKind: tax.rate_kind === "fixed" ? "fixed" : "percent",
        defaultForNew: tax.default_for_new,
      })),
    )
  }, [business, supabase])

  useEffect(() => {
    if (!business) return
    let cancelled = false
    void (async () => {
      try {
        const [{ data, error }, settings] = await Promise.all([
          supabase
            .from("business_taxes")
            .select("id, name, code, rate, rate_kind, default_for_new, position")
            .eq("business_id", business.id)
            .order("position")
            .order("name"),
          supabase.from("business_settings").select("tax_id, tax_rate").eq("business_id", business.id).maybeSingle(),
        ])
        if (cancelled) return
        if (error || settings.error) {
          toast.error(error?.message ?? settings.error?.message ?? "Couldn't load taxes.")
          return
        }
        setTaxId(settings.data?.tax_id ?? "")
        setTaxRate(String(settings.data?.tax_rate ?? 0))
        setTaxes(
          (data ?? []).map((tax) => ({
            id: tax.id,
            name: tax.name,
            code: tax.code,
            rate: Number(tax.rate),
            rateKind: tax.rate_kind === "fixed" ? "fixed" : "percent",
            defaultForNew: tax.default_for_new,
          })),
        )
      } finally {
        if (!cancelled) markReady()
      }
    })()
    return () => {
      cancelled = true
    }
  }, [business, markReady, supabase])

  function rateLabel(tax: TaxRecord) {
    if (tax.rateKind === "percent") {
      const rounded = Number(tax.rate.toFixed(3))
      return `${rounded}%`
    }
    return `${tax.rate.toFixed(2)} ${business?.currency ?? "USD"} on each item`
  }

  async function saveRegistration() {
    if (!business) return
    const rate = Number(taxRate)
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      toast.error("Tax rate must be a percent from 0 to 100.")
      return
    }
    setSavingRegistration(true)
    const { error } = await supabase
      .from("business_settings")
      .update({ tax_id: taxId.trim() || null, tax_rate: rate })
      .eq("business_id", business.id)
    setSavingRegistration(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Tax registration saved.")
  }

  async function save() {
    if (!business || !draft) return
    const name = draft.name.trim()
    const code = draft.code.trim().toUpperCase()
    const rate = Number(draft.rate)
    if (!name) {
      toast.error("Enter a tax name.")
      return
    }
    if (!code) {
      toast.error("Enter a tax code.")
      return
    }
    if (!Number.isFinite(rate) || rate < 0) {
      toast.error("Enter a rate of zero or more.")
      return
    }
    if (draft.rateKind === "percent" && rate > 100) {
      toast.error("A percent rate cannot be more than 100.")
      return
    }
    setSaving(true)
    const payload = {
      business_id: business.id,
      name,
      code,
      rate,
      rate_kind: draft.rateKind,
      default_for_new: draft.defaultForNew,
      position: draft.id ? taxes.findIndex((tax) => tax.id === draft.id) : taxes.length,
    }
    const result = draft.id
      ? await supabase.from("business_taxes").update(payload).eq("id", draft.id).eq("business_id", business.id)
      : await supabase.from("business_taxes").insert(payload)
    setSaving(false)
    if (result.error) {
      toast.error(result.error.message)
      return
    }
    toast.success(draft.id ? "Tax updated." : "Tax added.")
    setDraft(null)
    await load()
  }

  async function remove() {
    if (!business || !draft?.id) return
    setSaving(true)
    const { error } = await supabase.from("business_taxes").delete().eq("id", draft.id).eq("business_id", business.id)
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Tax removed.")
    setDraft(null)
    await load()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-heading text-xl font-medium tracking-tight">Taxes</h1>
        <Button type="button" disabled={!ready || !business || !canManage} onClick={() => setDraft(emptyDraft)}>
          New tax
        </Button>
      </div>
      {listReady ? (
      <>
      <Card>
        <CardHeader>
          <CardTitle>Registration</CardTitle>
          <CardDescription>The tax ID printed on documents, and the rate charged at the register.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="registration-tax-id">Tax ID</FieldLabel>
              <Input id="registration-tax-id" value={taxId} disabled={!canManage} onValueChange={setTaxId} />
            </Field>
            <Field>
              <FieldLabel htmlFor="registration-tax-rate">Tax rate (%)</FieldLabel>
              <Input
                id="registration-tax-rate"
                type="number"
                min={0}
                max={100}
                step="0.001"
                value={taxRate}
                disabled={!canManage}
                onValueChange={setTaxRate}
              />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="button" disabled={!ready || !business || savingRegistration || !canManage} onClick={() => void saveRegistration()}>
            {savingRegistration ? "Saving…" : "Save registration"}
          </Button>
        </CardFooter>
      </Card>
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Rate</TableHead>
              <TableHead>New products</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {taxes.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  No taxes yet. New tax adds a rate products can use.
                </TableCell>
              </TableRow>
            ) : (
              taxes.map((tax) => (
                <TableRow
                  key={tax.id}
                  className="cursor-pointer"
                  onClick={() =>
                    setDraft({
                      id: tax.id,
                      name: tax.name,
                      code: tax.code,
                      rate: String(tax.rate),
                      rateKind: tax.rateKind,
                      defaultForNew: tax.defaultForNew,
                    })
                  }
                >
                  <TableCell>{tax.name}</TableCell>
                  <TableCell>{tax.code}</TableCell>
                  <TableCell>{rateLabel(tax)}</TableCell>
                  <TableCell>
                    {tax.defaultForNew ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="size-2 rounded-full bg-emerald-500" />
                        Added by default
                      </span>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      </>
      ) : (
        <TableSkeleton columns={5} toolbar={false} />
      )}
      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit tax" : "New tax"}</DialogTitle>
          </DialogHeader>
          {draft ? (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="tax-name">Name</FieldLabel>
                <Input id="tax-name" value={draft.name} onValueChange={(value) => setDraft({ ...draft, name: value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="tax-code">Code</FieldLabel>
                <Input id="tax-code" value={draft.code} onValueChange={(value) => setDraft({ ...draft, code: value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="tax-kind">Rate</FieldLabel>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)]">
                  <Input id="tax-kind" type="number" min="0" step="0.001" value={draft.rate} onValueChange={(value) => setDraft({ ...draft, rate: value })} />
                  <Select
                    value={draft.rateKind}
                    items={{ percent: "Percent", fixed: "On each item" }}
                    onValueChange={(value) => setDraft({ ...draft, rateKind: value === "fixed" ? "fixed" : "percent" })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percent">Percent</SelectItem>
                      <SelectItem value="fixed">On each item</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </Field>
              <Field>
                <div className="flex items-center justify-between gap-3">
                  <FieldLabel htmlFor="tax-default">Added by default</FieldLabel>
                  <Switch
                    id="tax-default"
                    checked={draft.defaultForNew}
                    onCheckedChange={(checked) => setDraft({ ...draft, defaultForNew: checked })}
                  />
                </div>
                <p className="text-sm text-muted-foreground">New products start with this tax applicable.</p>
              </Field>
            </FieldGroup>
          ) : null}
          <DialogFooter>
            {draft?.id ? (
              <Button type="button" variant="ghost" disabled={saving || !canManage} onClick={() => void remove()}>
                Remove
              </Button>
            ) : null}
            <Button type="button" disabled={saving || !canManage} onClick={() => void save()}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
