"use client"

import { ChevronRight } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { FlowFrame } from "@/components/flow/flow-frame"
import { CountSheet } from "@/components/inventory/count-sheet"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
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
import { TableSkeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { money } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { parseImeis } from "@/lib/imei"
import { stockLocations } from "@/lib/locations"
import { findByCode } from "@/lib/scan"
import { formatInZone } from "@/lib/zoned-time"

type CountRow = {
  id: string
  number: string
  location_id: string
  status: string
  counted_on: string
  variance_value: number
  created_at: string
}

type LineRow = {
  product_id: string
  expected_qty: number
  counted_qty: number | null
  imeiText: string
  name: string
  sku: string
  barcode: string | null
  track_imei: boolean
}

export function CountsDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame businessKey={businessKey} title="Stock counts" description="Count what is on the shelf, then post the variance.">
      {({ business, supabase }) => <Counts business={business} supabase={supabase} />}
    </FlowFrame>
  )
}

function Counts({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const canManage = useCanManage(supabase, business.id)
  const [rows, setRows] = useState<CountRow[]>([])
  const [locations, setLocations] = useState<Record<string, string>>({})
  const [locationList, setLocationList] = useState<{ id: string; name: string }[]>([])
  const [filter, setFilter] = useState("all")
  const [locationId, setLocationId] = useState("all")
  const [ready, setReady] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newLocation, setNewLocation] = useState("")
  const [openId, setOpenId] = useState<string | null>(null)
  const [viewing, setViewing] = useState<CountRow | null>(null)
  const [viewVersion, setViewVersion] = useState(0)
  const [lines, setLines] = useState<LineRow[]>([])
  const [pending, setPending] = useState(false)
  const [scan, setScan] = useState("")
  const [lastScan, setLastScan] = useState("")
  const [scanFailed, setScanFailed] = useState(false)
  const [imeiOwners, setImeiOwners] = useState<Record<string, string>>({})
  const [scannedImeis, setScannedImeis] = useState<string[]>([])
  const scanRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const [countRes, locationRes] = await Promise.all([
      supabase.from("stock_counts").select("id, number, location_id, status, counted_on, variance_value, created_at").eq("business_id", business.id).order("created_at", { ascending: false }),
      supabase.from("locations").select("id, name, kind, parent_store_id").eq("business_id", business.id).order("name"),
    ])
    if (countRes.error || locationRes.error) toast.error(countRes.error?.message ?? locationRes.error?.message ?? "Could not load counts")
    setRows((countRes.data ?? []).map((row) => ({ ...row, variance_value: Number(row.variance_value) })))
    setLocationList(stockLocations(locationRes.data ?? []))
    setLocations(Object.fromEntries((locationRes.data ?? []).map((row) => [row.id, row.name])))
    setReady(true)
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const visible = rows.filter((row) => (filter === "all" || row.status === filter) && (locationId === "all" || row.location_id === locationId))

  const columns = useMemo<ColumnDef<DataTableFeatures, CountRow>[]>(
    () => [
      { accessorKey: "number", header: ({ column }) => <DataTableColumnHeader column={column} title="Number" />, filterFn: "includesString" },
      { id: "location", header: ({ column }) => <DataTableColumnHeader column={column} title="Location" />, cell: ({ row }) => locations[row.original.location_id] ?? "Location" },
      { accessorKey: "status", header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      { accessorKey: "counted_on", header: ({ column }) => <DataTableColumnHeader column={column} title="Date" />, cell: ({ row }) => formatInZone(row.original.created_at, business.timezone) },
      { accessorKey: "variance_value", header: ({ column }) => <DataTableColumnHeader column={column} title="Variance" />, cell: ({ row }) => money(row.original.variance_value, business.currency) },
      {
        id: "open",
        header: () => <span className="sr-only">Open</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-2">
            {["counting", "to_review"].includes(row.original.status) ? (
              <div onClick={(event) => event.stopPropagation()}>
                <Button variant="outline" size="sm" onClick={() => void openCount(row.original.id)}>
                  Open
                </Button>
              </div>
            ) : null}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </div>
        ),
      },
    ],
    [business.currency, business.timezone, locations],
  )

  async function openCount(id: string) {
    const [lineRes, productRes, imeiRes] = await Promise.all([
      supabase.from("stock_count_lines").select("product_id, expected_qty, counted_qty, imeis").eq("count_id", id),
      supabase.from("products").select("id, name, sku, barcode, track_imei").eq("business_id", business.id),
      supabase.from("product_imeis").select("product_id, imei").eq("business_id", business.id).eq("status", "in_stock"),
    ])
    if (lineRes.error || productRes.error) {
      toast.error(lineRes.error?.message ?? productRes.error?.message ?? "Could not open the count")
      return
    }
    const names = Object.fromEntries((productRes.data ?? []).map((product) => [product.id, product]))
    setLines(
      (lineRes.data ?? []).map((line) => ({
        product_id: line.product_id,
        expected_qty: Number(line.expected_qty),
        counted_qty: line.counted_qty == null ? null : Number(line.counted_qty),
        imeiText: (line.imeis ?? []).join("\n"),
        name: names[line.product_id]?.name ?? "Product",
        sku: names[line.product_id]?.sku ?? "",
        barcode: names[line.product_id]?.barcode ?? null,
        track_imei: Boolean(names[line.product_id]?.track_imei),
      })),
    )
    setImeiOwners(Object.fromEntries((imeiRes.data ?? []).filter((unit) => unit.imei).map((unit) => [unit.imei as string, unit.product_id])))
    setScannedImeis([])
    setScan("")
    setLastScan("")
    setScanFailed(false)
    setOpenId(id)
  }

  function countScan(input: HTMLInputElement) {
    const code = scan.trim()
    if (!code) return
    const imei = parseImeis(code)[0] ?? ""
    const owner = /^\d{15}$/.test(code) ? imeiOwners[imei] : undefined
    const line = owner ? lines.find((item) => item.product_id === owner) : findByCode(lines, code)
    const reject = (message: string) => {
      setLastScan(message)
      setScanFailed(true)
      input.select()
    }
    if (!line) {
      reject(`No product in this count matches ${code}.`)
      return
    }
    if (owner) {
      if (scannedImeis.includes(imei)) {
        reject(`IMEI ${imei} was already counted.`)
        return
      }
      setScannedImeis((current) => [...current, imei])
    }
    const next = (line.counted_qty ?? 0) + 1
    setLines((current) => current.map((item) => (item.product_id === line.product_id ? { ...item, counted_qty: (item.counted_qty ?? 0) + 1 } : item)))
    setLastScan(`${line.name}: ${next} counted`)
    setScanFailed(false)
    setScan("")
    document.getElementById(`count-line-${line.product_id}`)?.scrollIntoView({ block: "nearest" })
  }

  async function createCount() {
    if (!newLocation) {
      toast.error("Choose a location.")
      return
    }
    setPending(true)
    try {
      const id = await callRpc<string>(supabase, "create_stock_count", { p_business_id: business.id, p_location_id: newLocation })
      setCreating(false)
      await load()
      await openCount(id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start the count")
    } finally {
      setPending(false)
    }
  }

  async function saveCount(finish: boolean) {
    if (!openId) return
    setPending(true)
    try {
      await callRpc(supabase, "save_stock_count_lines", {
        p_count_id: openId,
        p_lines: lines.map((line) => ({
          product_id: line.product_id,
          counted_qty: line.counted_qty ?? line.expected_qty,
          imeis: parseImeis(line.imeiText),
        })),
      })
      if (finish) await callRpc(supabase, "finish_stock_count", { p_count_id: openId })
      toast.success(finish ? "Count posted." : "Count saved.")
      setOpenId(null)
      await load()
      setViewVersion((current) => current + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the count")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filter} items={{ all: "All", counting: "Counting", to_review: "To review", finished: "Finished" }} onValueChange={(value) => setFilter(value ?? "all")}>
          <SelectTrigger size="sm" className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="counting">Counting</SelectItem>
            <SelectItem value="to_review">To review</SelectItem>
            <SelectItem value="finished">Finished</SelectItem>
          </SelectContent>
        </Select>
        <Select value={locationId} items={{ all: "All locations", ...Object.fromEntries(locationList.map((location) => [location.id, location.name])) }} onValueChange={(value) => setLocationId(value ?? "all")}>
          <SelectTrigger size="sm" className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All locations</SelectItem>
            {locationList.map((location) => (
              <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button className="ml-auto" disabled={!canManage} onClick={() => setCreating(true)}>New count</Button>
      </div>
      {ready ? (
        <>
          <DataTable
            columns={columns}
            data={visible}
            filterColumn="number"
            filterPlaceholder="Search count number"
            empty="No stock counts yet."
            getRowId={(row) => row.id}
            onRowClick={(row) => setViewing(row)}
            isRowSelected={(row) => row.id === viewing?.id}
          />
          <CountSheet
            business={business}
            supabase={supabase}
            count={viewing}
            locations={locations}
            version={viewVersion}
            onOpenChange={(next) => {
              if (!next) setViewing(null)
            }}
            onContinue={(row) => {
              setViewing(null)
              void openCount(row.id)
            }}
          />
        </>
      ) : (
        <TableSkeleton />
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New count</DialogTitle>
            <DialogDescription>Choose the location to count.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="count-location">Location</Label>
            <Select value={newLocation} items={Object.fromEntries(locationList.map((location) => [location.id, location.name]))} onValueChange={(value) => setNewLocation(value ?? "")}>
              <SelectTrigger id="count-location" className="w-full"><SelectValue placeholder="Location" /></SelectTrigger>
              <SelectContent>
                {locationList.map((location) => (
                  <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button disabled={pending} onClick={() => void createCount()}>Start count</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={openId !== null} onOpenChange={(open) => { if (!open) setOpenId(null) }}>
        <DialogContent className="sm:max-w-2xl" initialFocus={scanRef}>
          <DialogHeader>
            <DialogTitle>Count lines</DialogTitle>
            <DialogDescription>Enter the counted quantity. IMEI products also need the IMEI numbers that were not expected, or the ones that are missing.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="count-scan">Scan to count</Label>
            <Input
              id="count-scan"
              ref={scanRef}
              value={scan}
              onValueChange={setScan}
              placeholder="Scan a barcode, SKU, or IMEI"
              onKeyDown={(event) => {
                if (event.key !== "Enter") return
                event.preventDefault()
                countScan(event.currentTarget)
              }}
            />
            <p className={`text-xs ${scanFailed ? "text-destructive" : "text-muted-foreground"}`} aria-live="polite">
              {lastScan || "Each scan adds one to that product's counted quantity."}
            </p>
          </div>
          <div className="grid max-h-[28rem] gap-3 overflow-y-auto">
            {lines.map((line) => (
              <div key={line.product_id} id={`count-line-${line.product_id}`} className="grid gap-2 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span>{line.name}</span>
                  <span className="text-muted-foreground">Expected {line.expected_qty}</span>
                </div>
                <Input
                  type="number"
                  value={line.counted_qty ?? ""}
                  onValueChange={(value) =>
                    setLines((current) => current.map((item) => (item.product_id === line.product_id ? { ...item, counted_qty: value === "" ? null : Number(value) } : item)))
                  }
                />
                {line.track_imei ? (
                  <Textarea
                    aria-label={`IMEIs for ${line.name}`}
                    value={line.imeiText}
                    onChange={(event) => {
                      const value = event.target.value
                      setLines((current) => current.map((item) => (item.product_id === line.product_id ? { ...item, imeiText: value } : item)))
                    }}
                    placeholder="IMEIs to add or write off"
                  />
                ) : null}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => void saveCount(false)}>Save</Button>
            <Button disabled={pending || !canManage} onClick={() => void saveCount(true)}>Finish count</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
