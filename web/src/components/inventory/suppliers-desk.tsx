"use client"

import { ChevronRight } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { FlowFrame } from "@/components/flow/flow-frame"
import { SupplierSheet, type SupplierRecord } from "@/components/inventory/supplier-sheet"
import { Button } from "@/components/ui/button"
import { TableSkeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

export function SuppliersDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame businessKey={businessKey} title="Suppliers" description="People and companies that supply this business.">
      {({ business, supabase }) => <Suppliers business={business} supabase={supabase} />}
    </FlowFrame>
  )
}

function Suppliers({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const canManage = useCanManage(supabase, business.id)
  const [rows, setRows] = useState<SupplierRecord[]>([])
  const [ready, setReady] = useState(false)
  const [creating, setCreating] = useState(false)
  const [viewing, setViewing] = useState<SupplierRecord | null>(null)

  const load = useCallback(async () => {
    const result = await supabase
      .from("suppliers")
      .select("id, name, phone, email, tax_number, note, contact_name, contact_job_title, address_line1, address_line2, city, state, country, postcode, created_at, created_by")
      .eq("business_id", business.id)
      .order("name")
    if (result.error) toast.error(result.error.message)
    setRows(result.data ?? [])
    setReady(true)
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const columns = useMemo<ColumnDef<DataTableFeatures, SupplierRecord>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => `${row.name} ${row.tax_number ?? ""}`,
        header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
        cell: ({ row }) => row.original.name,
        filterFn: "includesString",
      },
      {
        accessorKey: "tax_number",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Tax number" />,
        cell: ({ row }) => row.original.tax_number || "—",
      },
      {
        accessorKey: "phone",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Mobile" />,
        cell: ({ row }) => row.original.phone || "—",
      },
      {
        accessorKey: "email",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
        cell: ({ row }) => row.original.email || "—",
      },
      {
        id: "open",
        header: () => <span className="sr-only">Open</span>,
        cell: () => <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />,
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button
          disabled={!canManage}
          onClick={() => {
            setViewing(null)
            setCreating(true)
          }}
        >
          New supplier
        </Button>
      </div>
      {ready ? (
        <>
          <DataTable
            columns={columns}
            data={rows}
            filterColumn="name"
            filterPlaceholder="Search by name or TIN"
            empty="No suppliers yet."
            getRowId={(row) => row.id}
            onRowClick={(row) => {
              setCreating(false)
              setViewing(row)
            }}
            isRowSelected={(row) => row.id === viewing?.id}
          />
          <SupplierSheet
            key={creating ? "new" : viewing?.id ?? "closed"}
            business={business}
            supabase={supabase}
            supplier={viewing}
            creating={creating}
            canManage={canManage}
            onOpenChange={(open) => {
              if (!open) {
                setViewing(null)
                setCreating(false)
              }
            }}
            onSaved={async () => {
              await load()
            }}
          />
        </>
      ) : (
        <TableSkeleton />
      )}
    </div>
  )
}
