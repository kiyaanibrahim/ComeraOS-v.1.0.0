"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { handleFrom } from "@/lib/constella/files"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type PageRow = { id: string; title: string; handle: string; published: boolean }

export function MarketingPages({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Pages" description="CMS pages for the storefront.">
      {({ business, supabase }) => <PagesBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function PagesBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [rows, setRows] = useState<PageRow[]>([])
  const [title, setTitle] = useState("")

  async function reload() {
    const result = await supabase.from("storefront_pages").select("id, title, handle, published").eq("business_id", business.id).order("title")
    setRows((result.data ?? []) as PageRow[])
  }

  useEffect(() => {
    let cancelled = false
    void supabase
      .from("storefront_pages")
      .select("id, title, handle, published")
      .eq("business_id", business.id)
      .order("title")
      .then((result) => {
        if (!cancelled) setRows((result.data ?? []) as PageRow[])
      })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase])

  return (
    <div className="grid gap-4">
      <form
        className="flex gap-2"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!title.trim()) return
          await supabase.from("storefront_pages").insert({
            business_id: business.id,
            title: title.trim(),
            handle: handleFrom(title),
            published: true,
          })
          setTitle("")
          await reload()
        }}
      >
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="New page title" />
        <Button type="submit">Add page</Button>
      </form>
      {rows.map((row) => (
        <Link key={row.id} href={`/app/${business.slug}/marketing/pages/${row.id}`} className="flex justify-between rounded-lg border px-3 py-2 text-sm">
          <span>{row.title}</span>
          <span className="text-muted-foreground">{row.published ? "Published" : "Draft"}</span>
        </Link>
      ))}
    </div>
  )
}

export function MarketingPageEditor({ businessKey, pageId }: { businessKey: string; pageId: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Edit page" description="Update storefront page content.">
      {({ business, supabase }) => <PageEditorBody business={business} supabase={supabase} pageId={pageId} />}
    </MarketingScreen>
  )
}

function PageEditorBody({ business, supabase, pageId }: { business: BusinessRecord; supabase: FlowClient; pageId: string }) {
  const [title, setTitle] = useState("")
  const [handle, setHandle] = useState("")
  const [body, setBody] = useState("")
  const [published, setPublished] = useState(false)
  const [message, setMessage] = useState("")

  useEffect(() => {
    void supabase
      .from("storefront_pages")
      .select("title, handle, body, published")
      .eq("id", pageId)
      .eq("business_id", business.id)
      .maybeSingle()
      .then((result) => {
        if (!result.data) return
        setTitle(result.data.title)
        setHandle(result.data.handle)
        setBody(result.data.body)
        setPublished(result.data.published)
      })
  }, [business.id, pageId, supabase])

  return (
    <form
      className="grid max-w-2xl gap-3"
      onSubmit={async (event) => {
        event.preventDefault()
        const saved = await supabase
          .from("storefront_pages")
          .update({ title, handle: handleFrom(handle || title), body, published, updated_at: new Date().toISOString() })
          .eq("id", pageId)
        setMessage(saved.error?.message ?? "Saved.")
      }}
    >
      <Input value={title} onChange={(event) => setTitle(event.target.value)} />
      <Input value={handle} onChange={(event) => setHandle(event.target.value)} />
      <Textarea value={body} onChange={(event) => setBody(event.target.value)} rows={10} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} />
        Published
      </label>
      <Button type="submit">Save page</Button>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
    </form>
  )
}
