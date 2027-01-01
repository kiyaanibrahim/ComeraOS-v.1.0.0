"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { handleFrom } from "@/lib/constella/files"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type ArticleRow = { id: string; title: string; handle: string; published: boolean }

export function MarketingBlog({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Blog posts" description="Articles for the storefront journal.">
      {({ business, supabase }) => <BlogBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function BlogBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [rows, setRows] = useState<ArticleRow[]>([])
  const [title, setTitle] = useState("")

  async function reload() {
    const result = await supabase.from("storefront_articles").select("id, title, handle, published").eq("business_id", business.id).order("created_at", { ascending: false })
    setRows((result.data ?? []) as ArticleRow[])
  }

  useEffect(() => {
    let cancelled = false
    void supabase
      .from("storefront_articles")
      .select("id, title, handle, published")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })
      .then((result) => {
        if (!cancelled) setRows((result.data ?? []) as ArticleRow[])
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
          const blog = await supabase.from("storefront_blogs").select("id").eq("business_id", business.id).limit(1).maybeSingle()
          if (!blog.data || !title.trim()) return
          await supabase.from("storefront_articles").insert({
            business_id: business.id,
            blog_id: blog.data.id,
            title: title.trim(),
            handle: handleFrom(title),
            published: true,
            published_at: new Date().toISOString(),
          })
          setTitle("")
          await reload()
        }}
      >
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="New post title" />
        <Button type="submit">Add post</Button>
      </form>
      {rows.map((row) => (
        <Link key={row.id} href={`/app/${business.slug}/marketing/blog/${row.id}`} className="flex justify-between rounded-lg border px-3 py-2 text-sm">
          <span>{row.title}</span>
          <span className="text-muted-foreground">{row.published ? "Published" : "Draft"}</span>
        </Link>
      ))}
    </div>
  )
}

export function MarketingArticleEditor({ businessKey, articleId }: { businessKey: string; articleId: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Edit post" description="Update a storefront article.">
      {({ business, supabase }) => <ArticleEditorBody business={business} supabase={supabase} articleId={articleId} />}
    </MarketingScreen>
  )
}

function ArticleEditorBody({
  business,
  supabase,
  articleId,
}: {
  business: BusinessRecord
  supabase: FlowClient
  articleId: string
}) {
  const [title, setTitle] = useState("")
  const [excerpt, setExcerpt] = useState("")
  const [body, setBody] = useState("")
  const [published, setPublished] = useState(false)
  const [message, setMessage] = useState("")

  useEffect(() => {
    void supabase
      .from("storefront_articles")
      .select("title, excerpt, body, published")
      .eq("id", articleId)
      .eq("business_id", business.id)
      .maybeSingle()
      .then((result) => {
        if (!result.data) return
        setTitle(result.data.title)
        setExcerpt(result.data.excerpt)
        setBody(result.data.body)
        setPublished(result.data.published)
      })
  }, [articleId, business.id, supabase])

  return (
    <form
      className="grid max-w-2xl gap-3"
      onSubmit={async (event) => {
        event.preventDefault()
        const saved = await supabase
          .from("storefront_articles")
          .update({
            title,
            excerpt,
            body,
            published,
            published_at: published ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", articleId)
        setMessage(saved.error?.message ?? "Saved.")
      }}
    >
      <Input value={title} onChange={(event) => setTitle(event.target.value)} />
      <Input value={excerpt} onChange={(event) => setExcerpt(event.target.value)} placeholder="Excerpt" />
      <Textarea value={body} onChange={(event) => setBody(event.target.value)} rows={10} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} />
        Published
      </label>
      <Button type="submit">Save post</Button>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
    </form>
  )
}
