"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { ThemeLivePreview } from "@/components/themes/theme-live-preview"
import { ThemePreviewCard } from "@/components/themes/theme-preview-card"
import { Button } from "@/components/ui/button"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { parseMarketplaceThemes, type MarketplaceTheme } from "@/lib/themes/marketplace"
import { assertThemeFiles, readThemeUpload, themeNameFromFiles } from "@/lib/themes/unzip"

type InstalledTheme = { id: string; name: string; role: string; catalog_theme_id: string | null }

export function MarketingThemes({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen
      businessKey={businessKey}
      title="Your themes"
      description="Themes installed on this store."
      action={
        <Button variant="outline" render={<a href={`/s/${businessKey}`} target="_blank" rel="noreferrer" />}>
          View store
        </Button>
      }
    >
      {({ business, supabase }) => <ThemeBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function ThemeBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [catalog, setCatalog] = useState<MarketplaceTheme[]>([])
  const [installed, setInstalled] = useState<InstalledTheme[]>([])
  const [liveId, setLiveId] = useState<string | null>(null)
  const [message, setMessage] = useState("")
  const [importing, setImporting] = useState(false)

  async function reload() {
    const [catalogResult, themeResult, storeResult] = await Promise.all([
      supabase.rpc("theme_marketplace"),
      supabase.from("storefront_themes").select("id, name, role, catalog_theme_id").eq("business_id", business.id).order("updated_at", { ascending: false }),
      supabase.from("storefronts").select("published_theme_id, slug").eq("business_id", business.id).maybeSingle(),
    ])
    setCatalog(parseMarketplaceThemes(catalogResult.data))
    setInstalled((themeResult.data ?? []) as InstalledTheme[])
    setLiveId(storeResult.data?.published_theme_id ?? null)
  }

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      supabase.rpc("theme_marketplace"),
      supabase.from("storefront_themes").select("id, name, role, catalog_theme_id").eq("business_id", business.id).order("updated_at", { ascending: false }),
      supabase.from("storefronts").select("published_theme_id").eq("business_id", business.id).maybeSingle(),
    ]).then(([catalogResult, themeResult, storeResult]) => {
      if (cancelled) return
      setCatalog(parseMarketplaceThemes(catalogResult.data))
      setInstalled((themeResult.data ?? []) as InstalledTheme[])
      setLiveId(storeResult.data?.published_theme_id ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase])

  const live = installed.find((theme) => theme.id === liveId) ?? installed.find((theme) => theme.role === "live") ?? null
  const library = installed.filter((theme) => theme.role === "library" && theme.id !== live?.id)
  const draft = installed.find((theme) => theme.role === "draft") ?? null
  const previewSrc = `/s/${business.slug}`

  async function importTheme(file: File) {
    setImporting(true)
    setMessage("")
    try {
      const files = assertThemeFiles(await readThemeUpload(file))
      const imported = await supabase.rpc("import_storefront_theme", {
        p_business_id: business.id,
        p_name: themeNameFromFiles(files, file.name),
        p_files: files,
      })
      if (imported.error) throw new Error(imported.error.message)
      setMessage(`${themeNameFromFiles(files, file.name)} is in the theme library.`)
      await reload()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import that theme.")
    } finally {
      setImporting(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  return (
    <div className="grid gap-10">
      {message ? <p className="text-sm">{message}</p> : null}

      <section className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Current theme</p>
            <p className="text-sm text-muted-foreground">Shoppers see this theme on the published store.</p>
          </div>
          <Button render={<Link href={`/app/${business.slug}/marketing/editor`} />}>Customize</Button>
        </div>
        <ThemeLivePreview src={previewSrc} title={live?.name ?? "Store"} />
        <p className="text-sm font-medium">{live?.name ?? "No live theme yet"}</p>
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium">Theme library</p>
          <div className="flex gap-2">
            <input
              ref={inputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void importTheme(file)
              }}
            />
            <Button variant="outline" disabled={importing} onClick={() => inputRef.current?.click()}>
              {importing ? "Importing…" : "Import theme"}
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Import a Liquid theme zip. Constella reads Shopify-style layout, sections, snippets, and JSON templates.
        </p>
        {library.length === 0 && !draft ? <p className="text-sm text-muted-foreground">No other themes in this library yet.</p> : null}
        {draft ? (
          <div className="flex items-center justify-between rounded-xl border px-4 py-3">
            <div>
              <p className="text-sm font-medium">{draft.name}</p>
              <p className="text-xs text-muted-foreground">Unpublished draft</p>
            </div>
            <Button size="sm" variant="outline" render={<Link href={`/app/${business.slug}/marketing/editor`} />}>
              Customize
            </Button>
          </div>
        ) : null}
        {library.map((theme) => (
          <div key={theme.id} className="flex items-center justify-between rounded-xl border px-4 py-3">
            <div>
              <p className="text-sm font-medium">{theme.name}</p>
              <p className="text-xs text-muted-foreground">In the library</p>
            </div>
            <Button
              size="sm"
              onClick={async () => {
                const published = await supabase.rpc("publish_storefront_theme", {
                  p_business_id: business.id,
                  p_theme_id: theme.id,
                })
                setMessage(published.error?.message ?? `${theme.name} is live.`)
                await reload()
              }}
            >
              Publish
            </Button>
          </div>
        ))}
      </section>

      <section className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Discover themes</p>
            <p className="text-sm text-muted-foreground">Free and paid website templates for this store.</p>
          </div>
          <Button variant="outline" render={<Link href={`/themes?business=${business.slug}`} />}>
            Visit Theme Store
          </Button>
        </div>
        <div className="grid items-stretch gap-4 md:grid-cols-2">
          {catalog.slice(0, 4).map((theme) => (
            <ThemePreviewCard key={theme.id} theme={theme} href={`/themes/${theme.slug}?business=${business.slug}`} />
          ))}
        </div>
      </section>
    </div>
  )
}
