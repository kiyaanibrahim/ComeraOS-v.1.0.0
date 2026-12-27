"use client"

import { cn } from "cn"
import { Clock, MapPin, Monitor, User, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { money } from "@/lib/flow/format"
import { paymentLabel } from "@/lib/print/receipt"
import { formatInZone } from "@/lib/zoned-time"

export type SessionSheetSession = {
  id: string
  number: string
  register: string
  location: string
  openedAt: string
  closedAt: string | null
  open: boolean
  opener: string
  closer: string
  openingCash: number
  duration: string
  openedLabel: string
  closedLabel: string
}

export type SessionPaymentView = {
  id: string
  method: string
  amount: number
  status: string
  createdAt: string
  billNumber: string | null
}

export type SessionCashMoveView = {
  id: string
  kind: string
  amount: number
  note: string | null
  createdAt: string
  actor: string
}

const METHOD_ORDER = ["cash", "card", "bank_transfer", "on_account"]

function Fact({ icon, label, children, className }: { icon: React.ReactNode; label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 rounded-xl bg-card px-3 py-2.5 ring-1 ring-foreground/10", className)}>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted/80 text-muted-foreground">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[11px] leading-none text-muted-foreground">{label}</span>
        <span className="mt-1 block truncate text-sm">{children}</span>
      </span>
    </div>
  )
}

function openedAgo(duration: string, open: boolean) {
  if (!open) return duration
  return `Opened ${duration.replace(/^Open\s+/, "")} ago`
}

function when(value: string, timeZone: string) {
  return formatInZone(value, timeZone, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
}

export function SessionSheet({
  open,
  onOpenChange,
  session,
  loading,
  currency,
  timeZone,
  payments,
  moves,
  busy,
  onForceClose,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  session: SessionSheetSession | null
  loading: boolean
  currency: string
  timeZone: string
  payments: SessionPaymentView[]
  moves: SessionCashMoveView[]
  busy: boolean
  onForceClose?: () => void
}) {
  const succeeded = payments.filter((row) => row.status === "succeeded")
  const received = (method: string) => succeeded.filter((row) => row.method === method).reduce((sum, row) => sum + row.amount, 0)
  const cashIn = moves.filter((row) => row.kind === "in").reduce((sum, row) => sum + row.amount, 0)
  const cashOut = moves.filter((row) => row.kind === "out").reduce((sum, row) => sum + row.amount, 0)
  const methods = [...new Set([...METHOD_ORDER, ...succeeded.map((row) => row.method)])]
  methods.sort((a, b) => {
    const ai = METHOD_ORDER.indexOf(a)
    const bi = METHOD_ORDER.indexOf(b)
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
  })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" showCloseButton={false} className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <SheetHeader className="sticky top-0 z-10 border-b bg-popover px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <SheetTitle className="text-lg">Session {session?.number ?? ""}</SheetTitle>
              <SheetDescription>
                {session ? `${session.register} · ${session.location}` : "Register session"}
              </SheetDescription>
            </div>
            <SheetClose render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Close" />}>
              <XIcon />
            </SheetClose>
          </div>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-5 py-4">
          {!session ? (
            <p className="text-sm text-muted-foreground">Loading session…</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Fact
                  label="Status"
                  icon={<span className={`size-2 rounded-full ${session.open ? "bg-emerald-500" : "bg-muted-foreground"}`} aria-hidden />}
                >
                  {session.open ? "Open" : "Closed"}
                </Fact>
                <Fact label="Register" icon={<Monitor className="size-3.5" />}>{session.register}</Fact>
                <Fact label="Location" icon={<MapPin className="size-3.5" />}>{session.location}</Fact>
                <Fact label="Opened by" icon={<User className="size-3.5" />}>{session.opener}</Fact>
                <Fact className="col-span-2" label="Duration" icon={<Clock className="size-3.5" />}>{openedAgo(session.duration, session.open)}</Fact>
              </div>
              <Tabs key={session.id} defaultValue="summary">
                <TabsList variant="line">
                  <TabsTrigger value="summary">Summary</TabsTrigger>
                  <TabsTrigger value="cash">Cash in and out</TabsTrigger>
                  <TabsTrigger value="payments">Payments</TabsTrigger>
                </TabsList>
                <TabsContent value="summary" className="flex flex-col gap-3 pt-3">
                  <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                    <h2 className="font-medium">Payments by type</h2>
                    {loading ? <p className="mt-3 text-sm text-muted-foreground">Loading payments…</p> : null}
                    {!loading ? (
                      <table className="mt-3 w-full text-sm">
                        <thead>
                          <tr className="text-xs text-muted-foreground">
                            <th className="pb-2 text-left font-normal">Type</th>
                            <th className="pb-2 text-right font-normal">Opening</th>
                            <th className="pb-2 text-right font-normal">Received</th>
                            <th className="pb-2 text-right font-normal">Expected</th>
                          </tr>
                        </thead>
                        <tbody>
                          {methods.map((method) => {
                            const opening = method === "cash" ? session.openingCash : 0
                            const taken = received(method)
                            const expected = method === "cash" ? opening + taken + cashIn - cashOut : taken
                            return (
                              <tr key={method} className="border-t">
                                <td className="py-2.5">{paymentLabel(method)}</td>
                                <td className="py-2.5 text-right tabular-nums">{money(opening, currency)}</td>
                                <td className="py-2.5 text-right tabular-nums">{money(taken, currency)}</td>
                                <td className="py-2.5 text-right font-medium tabular-nums">{money(expected, currency)}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    ) : null}
                  </section>
                  <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                    <h2 className="font-medium">Details</h2>
                    <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Opened</p>
                        <p className="mt-0.5">{session.openedLabel}</p>
                        <p className="text-xs text-muted-foreground">{session.opener}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Closed</p>
                        <p className="mt-0.5">{session.closedLabel || "—"}</p>
                        {session.closer ? <p className="text-xs text-muted-foreground">{session.closer}</p> : null}
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Duration</p>
                        <p className="mt-0.5">{session.duration}</p>
                      </div>
                    </div>
                  </section>
                </TabsContent>
                <TabsContent value="cash" className="pt-3">
                  <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                    <h2 className="font-medium">Cash in and out</h2>
                    {loading ? <p className="mt-3 text-sm text-muted-foreground">Loading cash movements…</p> : null}
                    {!loading && moves.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No cash moved in or out.</p> : null}
                    {!loading && moves.length > 0 ? (
                      <div className="mt-3 flex flex-col">
                        {moves.map((move) => (
                          <div key={move.id} className="grid grid-cols-[5rem_1fr_auto] gap-3 border-b py-2 text-sm last:border-b-0">
                            <span className={move.kind === "in" ? "text-emerald-500" : "text-muted-foreground"}>{move.kind === "in" ? "In" : "Out"}</span>
                            <span className="min-w-0">
                              <span className="block">{move.note || (move.kind === "in" ? "Cash in" : "Cash out")}</span>
                              <span className="block text-xs text-muted-foreground">
                                {when(move.createdAt, timeZone)}
                                {move.actor ? ` · ${move.actor}` : ""}
                              </span>
                            </span>
                            <span className="text-right tabular-nums">{money(move.kind === "out" ? -move.amount : move.amount, currency)}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </section>
                </TabsContent>
                <TabsContent value="payments" className="pt-3">
                  <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                    <h2 className="font-medium">Payments</h2>
                    {loading ? <p className="mt-3 text-sm text-muted-foreground">Loading payments…</p> : null}
                    {!loading && payments.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No payments on this session.</p> : null}
                    {!loading && payments.length > 0 ? (
                      <div className="mt-3 flex flex-col">
                        {payments.map((payment) => (
                          <div key={payment.id} className="grid grid-cols-[1fr_auto] gap-3 border-b py-2 text-sm last:border-b-0">
                            <span className="min-w-0">
                              <span className="block">{paymentLabel(payment.method)}</span>
                              <span className="block text-xs text-muted-foreground">
                                {when(payment.createdAt, timeZone)}
                                {payment.billNumber ? ` · ${payment.billNumber}` : ""}
                              </span>
                            </span>
                            <span className="text-right">
                              <span className="block tabular-nums">{money(payment.amount, currency)}</span>
                              <span className="block text-xs text-muted-foreground capitalize">{payment.status}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </section>
                </TabsContent>
              </Tabs>
              {session.open && onForceClose ? (
                <div className="flex justify-end">
                  <Button type="button" variant="destructive" disabled={busy} onClick={onForceClose}>
                    Force close
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
