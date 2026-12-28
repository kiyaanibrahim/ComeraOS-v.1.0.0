"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { FlowFrame } from "@/components/flow/flow-frame"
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
import { TableSkeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type SupplierRow = {
  id: string
  name: string
  phone: string | null
  email: string | null
}

export function SuppliersDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame businessKey={businessKey} title="Suppliers" description="People and companies that supply this business.">
      {({ business, supabase }) => <Suppliers business={business} supabase={supabase} />}
    </FlowFrame>
  )
}

function Suppliers({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const canManage = useCanManage(supabase, business.id)
  const [rows, setRows] = useState<SupplierRow[]>([])
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [pending, setPending] = useState(false)

  const load = useCallback(async () => {
    const result = await supabase.from("suppliers").select("id, name, phone, email").eq("business_id", business.id).order("name")
    if (result.error) toast.error(result.error.message)
    setRows(result.data ?? [])
    setReady(true)
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const columns = useMemo<ColumnDef<DataTableFeatures, SupplierRow>[]>(
    () => [
      { accessorKey: "name", header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />, filterFn: "includesString" },
      { accessorKey: "phone", header: ({ column }) => <DataTableColumnHeader column={column} title="Mobile" />, cell: ({ row }) => row.original.phone || "—" },
      { accessorKey: "email", header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />, cell: ({ row }) => row.original.email || "—" },
    ],
    [],
  )

  async function createSupplier() {
    if (!name.trim()) {
      toast.error("Enter a supplier name.")
      return
    }
    setPending(true)
    const result = await supabase.from("suppliers").insert({
      business_id: business.id,
      name: name.trim(),
      phone: phone.trim() || null,
      email: email.trim() || null,
    })
    setPending(false)
    if (result.error) {
      toast.error(result.error.message)
      return
    }
    toast.success("Supplier added.")
    setOpen(false)
    setName("")
    setPhone("")
    setEmail("")
    await load()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button disabled={!canManage} onClick={() => setOpen(true)}>
          New supplier
        </Button>
      </div>
      {ready ? (
        <DataTable columns={columns} data={rows} filterColumn="name" filterPlaceholder="Search by name" empty="No suppliers yet." getRowId={(row) => row.id} />
      ) : (
        <TableSkeleton />
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New supplier</DialogTitle>
            <DialogDescription>Save the supplier name, mobile, and email.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-name">Name</Label>
              <Input id="supplier-name" value={name} onValueChange={setName} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-phone">Mobile</Label>
              <Input id="supplier-phone" value={phone} onValueChange={setPhone} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-email">Email</Label>
              <Input id="supplier-email" value={email} onValueChange={setEmail} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending} onClick={() => void createSupplier()}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
