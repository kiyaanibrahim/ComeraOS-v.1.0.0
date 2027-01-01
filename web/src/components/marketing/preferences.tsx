"use client"

import { useEffect, useState } from "react"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

export function MarketingPreferences({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Preferences" description="Store title, SEO, password, and publishing.">
      {({ business, supabase }) => <PreferencesBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function PreferencesBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [title, setTitle] = useState("")
  const [seoTitle, setSeoTitle] = useState("")
  const [seoDescription, setSeoDescription] = useState("")
  const [password, setPassword] = useState("")
  const [status, setStatus] = useState("draft")
  const [slug, setSlug] = useState("")
  const [message, setMessage] = useState("")

  useEffect(() => {
    void supabase
      .from("storefronts")
      .select("title, seo_title, seo_description, password, status, slug")
      .eq("business_id", business.id)
      .maybeSingle()
      .then((result) => {
        if (!result.data) return
        setTitle(result.data.title)
        setSeoTitle(result.data.seo_title)
        setSeoDescription(result.data.seo_description)
        setPassword(result.data.password)
        setStatus(result.data.status)
        setSlug(result.data.slug)
      })
  }, [business.id, supabase])

  return (
    <form
      className="grid max-w-xl gap-3"
      onSubmit={async (event) => {
        event.preventDefault()
        const saved = await supabase
          .from("storefronts")
          .update({
            title,
            seo_title: seoTitle,
            seo_description: seoDescription,
            password,
            status,
            updated_at: new Date().toISOString(),
          })
          .eq("business_id", business.id)
        setMessage(saved.error?.message ?? "Saved.")
      }}
    >
      <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Store title" />
      <Input value={seoTitle} onChange={(event) => setSeoTitle(event.target.value)} placeholder="SEO title" />
      <Textarea value={seoDescription} onChange={(event) => setSeoDescription(event.target.value)} placeholder="SEO description" />
      <Input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Store password" />
      <select className="rounded-lg border px-3 py-2 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="draft">Draft</option>
        <option value="published">Published</option>
        <option value="password">Password</option>
      </select>
      {slug ? (
        <a className="text-sm underline" href={`/s/${slug}`} target="_blank" rel="noreferrer">
          /s/{slug}
        </a>
      ) : null}
      <Button type="submit">Save preferences</Button>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
    </form>
  )
}
