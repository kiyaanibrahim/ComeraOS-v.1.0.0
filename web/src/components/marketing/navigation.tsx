"use client"

import { useEffect, useState } from "react"

import { MarketingScreen } from "@/components/marketing/marketing-screen"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type Menu = { id: string; title: string; handle: string }
type Item = { id: string; menu_id: string; label: string; href: string; sort_order: number }

export function MarketingNavigation({ businessKey }: { businessKey: string }) {
  return (
    <MarketingScreen businessKey={businessKey} title="Navigation" description="Header and footer menus.">
      {({ business, supabase }) => <NavBody business={business} supabase={supabase} />}
    </MarketingScreen>
  )
}

function NavBody({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [menus, setMenus] = useState<Menu[]>([])
  const [items, setItems] = useState<Item[]>([])

  async function reload() {
    const [menuResult, itemResult] = await Promise.all([
      supabase.from("storefront_menus").select("id, title, handle").eq("business_id", business.id).order("title"),
      supabase.from("storefront_menu_items").select("id, menu_id, label, href, sort_order").eq("business_id", business.id).order("sort_order"),
    ])
    setMenus((menuResult.data ?? []) as Menu[])
    setItems((itemResult.data ?? []) as Item[])
  }

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      supabase.from("storefront_menus").select("id, title, handle").eq("business_id", business.id).order("title"),
      supabase.from("storefront_menu_items").select("id, menu_id, label, href, sort_order").eq("business_id", business.id).order("sort_order"),
    ]).then(([menuResult, itemResult]) => {
      if (cancelled) return
      setMenus((menuResult.data ?? []) as Menu[])
      setItems((itemResult.data ?? []) as Item[])
    })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase])

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {menus.map((menu) => (
        <div key={menu.id} className="grid gap-2 rounded-xl border p-3">
          <p className="font-medium">{menu.title}</p>
          {items
            .filter((item) => item.menu_id === menu.id)
            .map((item) => (
              <div key={item.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <Input
                  defaultValue={item.label}
                  onBlur={async (event) => {
                    await supabase.from("storefront_menu_items").update({ label: event.target.value }).eq("id", item.id)
                  }}
                />
                <Input
                  defaultValue={item.href}
                  onBlur={async (event) => {
                    await supabase.from("storefront_menu_items").update({ href: event.target.value }).eq("id", item.id)
                  }}
                />
                <Button
                  variant="outline"
                  onClick={async () => {
                    await supabase.from("storefront_menu_items").delete().eq("id", item.id)
                    await reload()
                  }}
                >
                  Remove
                </Button>
              </div>
            ))}
          <Button
            variant="outline"
            onClick={async () => {
              await supabase.from("storefront_menu_items").insert({
                business_id: business.id,
                menu_id: menu.id,
                label: "New link",
                href: "/",
                sort_order: items.filter((item) => item.menu_id === menu.id).length,
              })
              await reload()
            }}
          >
            Add link
          </Button>
        </div>
      ))}
    </div>
  )
}
