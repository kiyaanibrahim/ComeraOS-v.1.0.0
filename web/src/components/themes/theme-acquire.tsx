"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { themePriceLabel, type MarketplaceTheme } from "@/lib/themes/marketplace"

type DeskBusiness = { id: string; name: string; slug: string }

export function ThemeAcquire({
  theme,
  businessSlug,
}: {
  theme: MarketplaceTheme
  businessSlug?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const [signedIn, setSignedIn] = useState(false)
  const [businesses, setBusinesses] = useState<DeskBusiness[]>([])
  const [businessId, setBusinessId] = useState("")
  const [message, setMessage] = useState("")
  const [pending, setPending] = useState(false)
  const paid = theme.price > 0
  const next = `/themes/${theme.slug}${businessSlug ? `?business=${businessSlug}` : ""}`

  useEffect(() => {
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        setSignedIn(false)
        return
      }
      setSignedIn(true)
      const members = await supabase
        .from("business_members")
        .select("role_key, businesses(id, name, slug)")
        .eq("user_id", data.user.id)
        .eq("status", "active")
      const rows = (members.data ?? []).flatMap((row) => {
        if (row.role_key !== "owner" && row.role_key !== "admin") return []
        const business = Array.isArray(row.businesses) ? row.businesses[0] : row.businesses
        if (!business?.id || !business.slug) return []
        return [{ id: business.id, name: business.name, slug: business.slug }]
      })
      setBusinesses(rows)
      const preferred = rows.find((row) => row.slug === businessSlug) ?? rows[0]
      if (preferred) setBusinessId(preferred.id)
    })
  }, [businessSlug, supabase])

  const selected = businesses.find((row) => row.id === businessId) ?? null

  if (!signedIn) {
    return (
      <div className="grid gap-3">
        <Button render={<Link href={`/login?next=${encodeURIComponent(next)}`} />}>
          {paid ? "Log in to buy theme" : "Log in to try theme"}
        </Button>
        <p className="text-sm text-muted-foreground">Sign in with a store admin account to add this theme.</p>
      </div>
    )
  }

  return (
    <div className="grid gap-3">
      {businesses.length > 1 ? (
        <label className="grid gap-1 text-sm">
          Store
          <select className="rounded-lg border px-2 py-2" value={businessId} onChange={(event) => setBusinessId(event.target.value)}>
            {businesses.map((business) => (
              <option key={business.id} value={business.id}>
                {business.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <Button
        disabled={!businessId || pending}
        onClick={async () => {
          setPending(true)
          setMessage("")
          const acquired = await supabase.rpc("acquire_storefront_theme", {
            p_business_id: businessId,
            p_catalog_theme_id: theme.id,
          })
          setPending(false)
          if (acquired.error) {
            setMessage(acquired.error.message)
            return
          }
          setMessage(paid ? `${theme.name} is in your theme library.` : `${theme.name} was added to your themes.`)
        }}
      >
        {pending ? "Please wait" : paid ? `Buy ${themePriceLabel(theme)}` : "Try theme"}
      </Button>
      {selected ? (
        <Link href={`/app/${selected.slug}/marketing/themes`} className="text-sm underline underline-offset-4">
          Open Your themes
        </Link>
      ) : (
        <p className="text-sm text-muted-foreground">You need owner or admin access on a store to add this theme.</p>
      )}
      {message ? <p className="text-sm">{message}</p> : null}
    </div>
  )
}
