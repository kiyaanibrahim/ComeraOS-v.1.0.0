"use client"

import { useCallback, useEffect, useState } from "react"
import { Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TableSkeleton, useListReady } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/sonner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DEFAULT_REVENUE_FEE_RATE, type DutyTariff } from "@/lib/flow/duty"
import { loadBusinessRole, loadDutyConfig } from "@/lib/flow/duty-load"
import { useBusiness } from "@/lib/flow/use-business"

type RateDraft = { key: string; agreement: string; country: string; rate: string }
type TariffDraft = { id: string | null; hsCode: string; description: string; rate: string; preferential: RateDraft[] }

function validRate(value: string, max = 1000) {
  const rate = Number(value)
  return value.trim() !== "" && Number.isFinite(rate) && rate >= 0 && rate <= max
}

export function DutyRatesDesk({ businessKey }: { businessKey: string }) {
  const { supabase, business, ready } = useBusiness(businessKey)
  const { ready: listReady, markReady } = useListReady(business?.id)
  const [isAdmin, setIsAdmin] = useState(false)
  const [feeRate, setFeeRate] = useState(String(DEFAULT_REVENUE_FEE_RATE))
  const [tariffs, setTariffs] = useState<DutyTariff[]>([])
  const [draft, setDraft] = useState<TariffDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const businessId = business?.id

  const load = useCallback(async () => {
    if (!businessId) return
    try {
      const config = await loadDutyConfig(supabase, businessId)
      setFeeRate(String(config.revenueFeeRate))
      setTariffs(config.tariffs)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load duty rates.")
    }
  }, [businessId, supabase])

  useEffect(() => {
    if (!businessId) return
    let cancelled = false
    void Promise.all([loadDutyConfig(supabase, businessId), loadBusinessRole(supabase, businessId)])
      .then(([config, role]) => {
        if (cancelled) return
        setFeeRate(String(config.revenueFeeRate))
        setTariffs(config.tariffs)
        setIsAdmin(role === null || role === "owner" || role === "admin")
      })
      .catch((error: unknown) => {
        if (!cancelled) toast.error(error instanceof Error ? error.message : "Couldn't load duty rates.")
      })
      .finally(() => {
        if (!cancelled) markReady()
      })
    return () => {
      cancelled = true
    }
  }, [businessId, markReady, supabase])

  async function saveFee() {
    if (!businessId) return
    if (!validRate(feeRate, 100)) {
      toast.error("Enter a revenue fee rate between 0 and 100.")
      return
    }
    setSaving(true)
    const { error } = await supabase
      .from("duty_settings")
      .upsert({ business_id: businessId, revenue_fee_rate: Number(feeRate) })
    setSaving(false)
    if (error) toast.error(error.message)
    else toast.success("Revenue fee rate saved.")
  }

  async function saveTariff() {
    if (!businessId || !draft) return
    const hsCode = draft.hsCode.trim()
    if (!hsCode || !validRate(draft.rate)) {
      toast.error("Enter an HS code and a duty rate.")
      return
    }
    if (draft.preferential.some((rate) => !rate.agreement.trim() || !rate.country.trim() || !validRate(rate.rate))) {
      toast.error("Each preferential rate needs an agreement, a country, and a rate.")
      return
    }
    setSaving(true)
    try {
      const payload = { hs_code: hsCode, description: draft.description.trim(), duty_rate: Number(draft.rate) }
      const result = draft.id
        ? await supabase.from("duty_tariffs").update(payload).eq("id", draft.id).select("id").single()
        : await supabase.from("duty_tariffs").insert({ ...payload, business_id: businessId }).select("id").single()
      if (result.error) throw new Error(result.error.code === "23505" ? "That HS code already has a tariff." : result.error.message)
      const tariffId = result.data.id
      const cleared = await supabase.from("duty_preferential_rates").delete().eq("tariff_id", tariffId)
      if (cleared.error) throw new Error(cleared.error.message)
      if (draft.preferential.length > 0) {
        const inserted = await supabase.from("duty_preferential_rates").insert(
          draft.preferential.map((rate) => ({
            business_id: businessId,
            tariff_id: tariffId,
            agreement: rate.agreement.trim(),
            country_of_origin: rate.country.trim(),
            duty_rate: Number(rate.rate),
          })),
        )
        if (inserted.error) throw new Error(inserted.error.message)
      }
      toast.success("Tariff saved.")
      setDraft(null)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the tariff.")
    } finally {
      setSaving(false)
    }
  }

  async function removeTariff() {
    if (!draft?.id) return
    setSaving(true)
    const { error } = await supabase.from("duty_tariffs").delete().eq("id", draft.id)
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Tariff deleted.")
    setDraft(null)
    await load()
  }

  function updateRate(key: string, patch: Partial<RateDraft>) {
    setDraft((current) =>
      current ? { ...current, preferential: current.preferential.map((rate) => (rate.key === key ? { ...rate, ...patch } : rate)) } : current,
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-heading text-xl font-medium tracking-tight">Duty rates</h1>
        <Button
          type="button"
          disabled={!ready || !business || !isAdmin}
          onClick={() => setDraft({ id: null, hsCode: "", description: "", rate: "0", preferential: [] })}
        >
          New tariff
        </Button>
      </div>
      {listReady ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Revenue fee</CardTitle>
              <CardDescription>The default revenue fee applied to the customs value of each shipment.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid max-w-xs gap-1.5">
                <Label htmlFor="duty-fee-rate">Revenue fee rate %</Label>
                <Input id="duty-fee-rate" type="number" min="0" max="100" step="0.001" value={feeRate} disabled={!isAdmin} onValueChange={setFeeRate} />
              </div>
            </CardContent>
            <CardFooter className="justify-end">
              <Button type="button" disabled={!isAdmin || saving} onClick={() => void saveFee()}>
                Save
              </Button>
            </CardFooter>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tariffs</CardTitle>
              <CardDescription>Duty rates by HS code. Shipments use these rates and can override them per product.</CardDescription>
            </CardHeader>
            <CardContent>
              {tariffs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No tariffs yet.</p>
              ) : (
                <div className="overflow-hidden rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>HS code</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Duty rate</TableHead>
                        <TableHead>Preferential rates</TableHead>
                        {isAdmin ? <TableHead className="w-0" /> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tariffs.map((tariff) => (
                        <TableRow key={tariff.id}>
                          <TableCell className="font-medium tabular-nums">{tariff.hs_code}</TableCell>
                          <TableCell className="whitespace-normal">{tariff.description || "—"}</TableCell>
                          <TableCell className="text-right tabular-nums">{tariff.duty_rate}%</TableCell>
                          <TableCell className="whitespace-normal text-muted-foreground">
                            {tariff.preferential.length === 0
                              ? "—"
                              : tariff.preferential.map((rate) => `${rate.agreement} · ${rate.country_of_origin} ${rate.duty_rate}%`).join(", ")}
                          </TableCell>
                          {isAdmin ? (
                            <TableCell>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setDraft({
                                    id: tariff.id,
                                    hsCode: tariff.hs_code,
                                    description: tariff.description,
                                    rate: String(tariff.duty_rate),
                                    preferential: tariff.preferential.map((rate) => ({
                                      key: rate.id,
                                      agreement: rate.agreement,
                                      country: rate.country_of_origin,
                                      rate: String(rate.duty_rate),
                                    })),
                                  })
                                }
                              >
                                Edit
                              </Button>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : (
        <TableSkeleton />
      )}

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit tariff" : "New tariff"}</DialogTitle>
            <DialogDescription>Set the standard duty rate and any free trade agreement rates.</DialogDescription>
          </DialogHeader>
          {draft ? (
            <div className="grid gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="tariff-hs">HS code</Label>
                  <Input id="tariff-hs" value={draft.hsCode} placeholder="8517.13.00" onValueChange={(value) => setDraft({ ...draft, hsCode: value })} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tariff-rate">Duty rate %</Label>
                  <Input id="tariff-rate" type="number" min="0" step="0.001" value={draft.rate} onValueChange={(value) => setDraft({ ...draft, rate: value })} />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="tariff-description">Description</Label>
                  <Input id="tariff-description" value={draft.description} onValueChange={(value) => setDraft({ ...draft, description: value })} />
                </div>
              </div>
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">Preferential rates</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        preferential: [...draft.preferential, { key: crypto.randomUUID(), agreement: "", country: "", rate: "0" }],
                      })
                    }
                  >
                    Add rate
                  </Button>
                </div>
                {draft.preferential.map((rate) => (
                  <div key={rate.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem_auto] items-center gap-2">
                    <Input aria-label="Agreement" placeholder="Agreement" value={rate.agreement} onValueChange={(value) => updateRate(rate.key, { agreement: value })} />
                    <Input aria-label="Country of origin" placeholder="Country" value={rate.country} onValueChange={(value) => updateRate(rate.key, { country: value })} />
                    <Input aria-label="Preferential duty rate %" type="number" min="0" step="0.001" value={rate.rate} onValueChange={(value) => updateRate(rate.key, { rate: value })} />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Remove preferential rate"
                      onClick={() => setDraft({ ...draft, preferential: draft.preferential.filter((item) => item.key !== rate.key) })}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <DialogFooter>
            {draft?.id ? (
              <Button type="button" variant="destructive" className="sm:mr-auto" disabled={saving} onClick={() => void removeTariff()}>
                Delete
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button type="button" disabled={saving} onClick={() => void saveTariff()}>
              Save tariff
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
