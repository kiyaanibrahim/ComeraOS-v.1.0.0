"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { normalizeThemeFiles, readTemplate } from "@/lib/constella/files"
import { defaultSettings, sectionSchemas } from "@/lib/constella/schema"
import type { JsonTemplate, ThemeFiles } from "@/lib/constella/types"
import { useBusiness } from "@/lib/flow/use-business"

const pages = [
  { id: "index", label: "Home" },
  { id: "catalog", label: "Catalog" },
  { id: "product", label: "Product" },
  { id: "page", label: "Page" },
  { id: "blog", label: "Blog" },
  { id: "cart", label: "Cart" },
]

export function MarketingEditor({ businessKey }: { businessKey: string }) {
  const flow = useBusiness(businessKey)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!flow.business) return
    let cancelled = false
    void flow.supabase.rpc("ensure_storefront", { p_business_id: flow.business.id }).then((result) => {
      if (cancelled) return
      if (result.error) setError(result.error.message)
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [flow.business, flow.supabase])

  if (!flow.ready) return <p className="p-6 text-sm text-muted-foreground">Opening the editor…</p>
  if (flow.error) return <p className="p-6 text-sm text-destructive">{flow.error}</p>
  if (!flow.business) return null
  if (!ready) return <p className="p-6 text-sm text-muted-foreground">Opening the editor…</p>
  if (error) return <p className="p-6 text-sm text-destructive">{error}</p>
  return <EditorBody businessKey={businessKey} businessId={flow.business.id} slug={flow.business.slug} supabase={flow.supabase} />
}

function EditorBody({
  businessKey,
  businessId,
  slug: businessSlug,
  supabase,
}: {
  businessKey: string
  businessId: string
  slug: string
  supabase: ReturnType<typeof useBusiness>["supabase"]
}) {
  const [themeId, setThemeId] = useState<string | null>(null)
  const [themeName, setThemeName] = useState("Theme")
  const [slug, setSlug] = useState(businessSlug)
  const [files, setFiles] = useState<ThemeFiles>({})
  const [page, setPage] = useState("index")
  const [selected, setSelected] = useState<string | null>(null)
  const [previewTick, setPreviewTick] = useState(0)
  const [message, setMessage] = useState("")
  const template = useMemo(() => readTemplate(files, page), [files, page])
  const schemas = useMemo(() => sectionSchemas(files), [files])

  useEffect(() => {
    void (async () => {
      const store = await supabase.from("storefronts").select("slug, published_theme_id").eq("business_id", businessId).maybeSingle()
      if (store.data?.slug) setSlug(store.data.slug)
      const draft = await supabase
        .from("storefront_themes")
        .select("id, name, files")
        .eq("business_id", businessId)
        .eq("role", "draft")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (draft.data) {
        setThemeId(draft.data.id)
        setThemeName(draft.data.name)
        setFiles(normalizeThemeFiles(draft.data.files as Record<string, unknown>))
        return
      }
      const live = await supabase
        .from("storefront_themes")
        .select("id, name, files, settings, catalog_theme_id")
        .eq("business_id", businessId)
        .eq("role", "live")
        .maybeSingle()
      if (!live.data) return
      const created = await supabase
        .from("storefront_themes")
        .insert({
          business_id: businessId,
          catalog_theme_id: live.data.catalog_theme_id,
          name: live.data.name,
          role: "draft",
          files: live.data.files,
          settings: live.data.settings,
        })
        .select("id, name, files")
        .single()
      if (created.data) {
        setThemeId(created.data.id)
        setThemeName(created.data.name)
        setFiles(normalizeThemeFiles(created.data.files as Record<string, unknown>))
      }
    })()
  }, [businessId, supabase])

  function writeTemplate(next: JsonTemplate) {
    setFiles((current) => ({ ...current, [`templates/${page}.json`]: JSON.stringify(next, null, 2) }))
  }

  async function saveDraft() {
    if (!themeId) return false
    const saved = await supabase
      .from("storefront_themes")
      .update({ files, updated_at: new Date().toISOString() })
      .eq("id", themeId)
    if (saved.error) {
      setMessage(saved.error.message)
      return false
    }
    setPreviewTick((value) => value + 1)
    setMessage("Draft saved.")
    return true
  }

  const current = selected ? template.sections[selected] : null
  const schema = current ? schemas[current.type] : null
  const pageLabel = pages.find((item) => item.id === page)?.label ?? "Home"

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-3">
        <Button variant="ghost" size="sm" render={<Link href={`/app/${businessKey}/marketing/themes`} />}>
          Exit
        </Button>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{themeName}</p>
          <p className="truncate text-xs text-muted-foreground">Draft · {pageLabel}</p>
        </div>
        <select
          className="ml-auto rounded-lg border bg-background px-2 py-1 text-sm"
          value={page}
          onChange={(event) => {
            setPage(event.target.value)
            setSelected(null)
          }}
        >
          {pages.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" onClick={() => void saveDraft()}>
          Save
        </Button>
        <Button
          size="sm"
          onClick={async () => {
            const saved = await saveDraft()
            if (!saved || !themeId) return
            const live = await supabase.from("storefront_themes").select("id").eq("business_id", businessId).eq("role", "live").maybeSingle()
            if (live.data) {
              await supabase.from("storefront_themes").update({ files, updated_at: new Date().toISOString() }).eq("id", live.data.id)
            }
            await supabase.from("storefronts").update({ status: "published", updated_at: new Date().toISOString() }).eq("business_id", businessId)
            setMessage("Published.")
          }}
        >
          Publish
        </Button>
      </header>
      <div className="grid min-h-0 flex-1 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col border-r">
          {current && schema ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center gap-2 border-b px-3 py-2">
                <button type="button" className="text-sm text-muted-foreground" onClick={() => setSelected(null)}>
                  {pageLabel}
                </button>
                <span className="text-sm font-medium">{schema.name}</span>
              </div>
              <div className="grid content-start gap-3 overflow-y-auto p-3">
                {schema.settings.map((field) => {
                  const value = String(current.settings?.[field.id] ?? field.default ?? "")
                  const update = (next: string) =>
                    writeTemplate({
                      ...template,
                      sections: {
                        ...template.sections,
                        [selected!]: { ...current, settings: { ...current.settings, [field.id]: next } },
                      },
                    })
                  return (
                    <label key={field.id} className="grid gap-1 text-xs">
                      {field.label}
                      {field.type === "textarea" ? (
                        <Textarea value={value} onChange={(event) => update(event.target.value)} />
                      ) : (
                        <Input value={value} onChange={(event) => update(event.target.value)} />
                      )}
                    </label>
                  )
                })}
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const index = template.order.indexOf(selected!)
                      if (index <= 0) return
                      const order = [...template.order]
                      ;[order[index - 1], order[index]] = [order[index], order[index - 1]]
                      writeTemplate({ ...template, order })
                    }}
                  >
                    Up
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const nextSections = { ...template.sections }
                      delete nextSections[selected!]
                      writeTemplate({ sections: nextSections, order: template.order.filter((id) => id !== selected) })
                      setSelected(null)
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="border-b px-3 py-2">
                <p className="text-sm font-medium">{pageLabel} page</p>
              </div>
              <div className="grid content-start gap-1 overflow-y-auto p-2">
                {template.order.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="rounded-lg px-2 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => setSelected(id)}
                  >
                    {schemas[template.sections[id]?.type ?? ""]?.name ?? template.sections[id]?.type ?? id}
                  </button>
                ))}
                <select
                  className="mt-2 rounded-lg border px-2 py-2 text-sm"
                  defaultValue=""
                  onChange={(event) => {
                    const type = event.target.value
                    if (!type) return
                    const id = `${type}-${Date.now()}`
                    writeTemplate({
                      sections: { ...template.sections, [id]: { type, settings: defaultSettings(schemas[type]?.settings ?? []) } },
                      order: [...template.order, id],
                    })
                    setSelected(id)
                    event.target.value = ""
                  }}
                >
                  <option value="">Add section</option>
                  {Object.entries(schemas).map(([type, item]) => (
                    <option key={type} value={type}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {message ? <p className="border-t px-3 py-2 text-xs text-muted-foreground">{message}</p> : null}
        </aside>
        <div className="min-h-0 bg-muted/40 p-4">
          <iframe
            key={`${slug}-${previewTick}`}
            title="Store preview"
            className="h-full w-full rounded-xl border bg-white shadow-sm"
            src={`/s/${slug}?preview=1`}
          />
        </div>
      </div>
    </div>
  )
}
