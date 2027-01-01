"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useDeskPathname } from "@/components/preview/preview-mode"
import {
  BoxesIcon,
  FrameIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  MonitorIcon,
  MoreHorizontalIcon,
  PackageIcon,
  PieChartIcon,
  PlusIcon,
  ScrollTextIcon,
  Settings2Icon,
  Trash2Icon,
  TruckIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { toast } from "@/components/ui/sonner"
import { useShellData, useShellShortcuts } from "@/components/shell/shell-data"
import { categoryForBusiness } from "@/lib/retail-category"
import { deskHref, deskRoot } from "@/lib/desk-path"
import { coreNav } from "@/lib/nav"
import { createClient } from "@/lib/supabase/client"

type Shortcut = { label: string; path: string }

const defaults: Shortcut[] = [
  { label: "POS", path: "pos" },
  { label: "Products", path: "products" },
  { label: "Inventory", path: "inventory" },
]

const sectionIcons: Record<string, LucideIcon> = {
  Home: LayoutDashboardIcon,
  "Point of Sale": MonitorIcon,
  Customers: UsersIcon,
  Procurement: TruckIcon,
  Products: PackageIcon,
  Inventory: BoxesIcon,
  Financials: LandmarkIcon,
  Analytics: PieChartIcon,
  Reporting: ScrollTextIcon,
  "Business settings": Settings2Icon,
}

function shortcutIcon(path: string) {
  const section = coreNav("business").find((item) =>
    item.items.some((page) => page.href === `/app/business/${path}` || page.href.endsWith(`/${path}`)),
  )
  const Icon = sectionIcons[section?.title ?? ""] ?? FrameIcon
  return <Icon />
}

export function NavShortcuts({ businessKey }: { businessKey: string }) {
  const pathname = useDeskPathname()
  const { isMobile } = useSidebar()
  const seeded = useShellShortcuts(businessKey)
  const shellData = useShellData()
  const category = categoryForBusiness(businessKey, shellData.businesses, shellData.business?.record)
  const [loaded, setLoaded] = useState<{
    key: string
    businessId: string | null
    shortcuts: Shortcut[]
    customized: boolean
  } | null>(null)
  const current = loaded?.key === businessKey ? loaded : null
  const businessId = current?.businessId ?? seeded.businessId
  const customized = current?.customized ?? seeded.customized
  const saved = current?.shortcuts ?? (seeded.customized ? seeded.shortcuts : [])
  const visible = customized ? saved.filter((item) => item.path) : defaults
  const pages = coreNav(businessKey, category).flatMap((section) =>
    section.items.flatMap((item) => {
      const prefix = `${deskRoot(pathname)}/${businessKey}/`
      const href = deskHref(item.href, pathname)
      if (!href.startsWith(prefix)) return []
      const path = href.slice(prefix.length)
      if (!path || visible.some((shortcut) => shortcut.path === path)) return []
      return [{ section: section.title, label: item.label, path }]
    }),
  )
  const groups = [...new Set(pages.map((page) => page.section))]

  useEffect(() => {
    if (seeded.businessId) return
    let cancelled = false
    const supabase = createClient()
    void (async () => {
      const business = await supabase.from("businesses").select("id").eq("slug", businessKey).maybeSingle()
      if (cancelled) return
      if (business.error || !business.data) {
        setLoaded({ key: businessKey, businessId: null, shortcuts: [], customized: false })
        return
      }
      const rows = await supabase
        .from("nav_shortcuts")
        .select("label, path, position")
        .eq("business_id", business.data.id)
        .order("position")
      if (cancelled) return
      if (rows.error) {
        toast.error(rows.error.message)
        setLoaded({ key: businessKey, businessId: business.data.id, shortcuts: [], customized: false })
        return
      }
      setLoaded({
        key: businessKey,
        businessId: business.data.id,
        shortcuts: (rows.data ?? []).filter((row) => row.path).map((row) => ({ label: row.label, path: row.path })),
        customized: (rows.data ?? []).length > 0,
      })
    })()
    return () => {
      cancelled = true
    }
  }, [businessKey, seeded.businessId])

  async function persist(next: Shortcut[]) {
    if (!businessId) return
    const supabase = createClient()
    const removed = await supabase.from("nav_shortcuts").delete().eq("business_id", businessId)
    if (removed.error) {
      toast.error(removed.error.message)
      return
    }
    const records = next.length
      ? next.map((item, position) => ({ business_id: businessId, label: item.label, path: item.path, position }))
      : [{ business_id: businessId, label: "", path: "", position: 0 }]
    const inserted = await supabase.from("nav_shortcuts").insert(records)
    if (inserted.error) {
      toast.error(inserted.error.message)
      const rows = await supabase
        .from("nav_shortcuts")
        .select("label, path, position")
        .eq("business_id", businessId)
        .order("position")
      setLoaded({
        key: businessKey,
        businessId,
        shortcuts: (rows.data ?? []).filter((row) => row.path).map((row) => ({ label: row.label, path: row.path })),
        customized: (rows.data ?? []).length > 0,
      })
      return
    }
    setLoaded({ key: businessKey, businessId, shortcuts: next, customized: true })
  }

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Shortcuts</SidebarGroupLabel>
      <SidebarMenu className="gap-1">
        {visible.map((item) => (
          <SidebarMenuItem key={item.path}>
            <SidebarMenuButton isActive={pathname === `${deskRoot(pathname)}/${businessKey}/${item.path}`} render={<Link href={`${deskRoot(pathname)}/${businessKey}/${item.path}`} />}>
              {shortcutIcon(item.path)}
              <span>{item.label}</span>
            </SidebarMenuButton>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuAction showOnHover className="aria-expanded:bg-muted" />}>
                <MoreHorizontalIcon />
                <span className="sr-only">More</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-fit" side={isMobile ? "bottom" : "right"} align={isMobile ? "end" : "start"}>
                <DropdownMenuItem onClick={() => void persist(visible.filter((shortcut) => shortcut.path !== item.path))}>
                  <Trash2Icon />
                  <span>Remove</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        ))}
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger render={<SidebarMenuButton />}>
              <PlusIcon />
              <span>Add shortcut</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-52" side={isMobile ? "bottom" : "right"} align="start">
              {groups.length === 0 ? (
                <DropdownMenuItem disabled>Every page is already pinned</DropdownMenuItem>
              ) : (
                groups.map((group) => (
                  <DropdownMenuSub key={group}>
                    <DropdownMenuSubTrigger>{group}</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {pages
                        .filter((page) => page.section === group)
                        .map((page) => (
                          <DropdownMenuItem key={page.path} onClick={() => void persist([...visible, { label: page.label, path: page.path }])}>
                            {page.label}
                          </DropdownMenuItem>
                        ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  )
}
