"use client"

import { useEffect, useState } from "react"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { Button } from "@/components/ui/button"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type FileRow = { id: string; name: string; path: string; mime: string }

export function MarketingFiles({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Files" description="Images used by the storefront and CMS.">
      {({ business, supabase }) => <FilesBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function FilesBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [rows, setRows] = useState<FileRow[]>([])
  const [message, setMessage] = useState("")

  async function reload() {
    const result = await supabase.from("storefront_files").select("id, name, path, mime").eq("business_id", business.id).order("created_at", { ascending: false })
    setRows((result.data ?? []) as FileRow[])
  }

  useEffect(() => {
    let cancelled = false
    void supabase
      .from("storefront_files")
      .select("id, name, path, mime")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })
      .then((result) => {
        if (!cancelled) setRows((result.data ?? []) as FileRow[])
      })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase])

  return (
    <div className="grid gap-4">
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
        onChange={async (event) => {
          const file = event.target.files?.[0]
          if (!file) return
          const path = `${business.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, "-")}`
          const uploaded = await supabase.storage.from("storefront-files").upload(path, file, { contentType: file.type })
          if (uploaded.error) {
            setMessage(uploaded.error.message)
            return
          }
          await supabase.from("storefront_files").insert({
            business_id: business.id,
            name: file.name,
            path,
            mime: file.type,
            size_bytes: file.size,
          })
          await reload()
        }}
      />
      {message ? <p className="text-sm text-destructive">{message}</p> : null}
      {rows.map((row) => (
        <div key={row.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
          <span>{row.name}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              await supabase.storage.from("storefront-files").remove([row.path])
              await supabase.from("storefront_files").delete().eq("id", row.id)
              await reload()
            }}
          >
            Delete
          </Button>
        </div>
      ))}
    </div>
  )
}
