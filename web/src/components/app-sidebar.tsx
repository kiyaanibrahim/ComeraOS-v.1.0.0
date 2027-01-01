"use client"

import * as React from "react"
import { Suspense } from "react"
import { useRouter } from "next/navigation"

import { LayerSwitcher } from "@/components/team-switcher"
import { NavMain } from "@/components/nav-main"
import { NavShortcuts } from "@/components/nav-shortcuts"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar"
import { motion, useReducedMotion } from "motion/react"

import { NavModule } from "@/components/nav-module"
import { useShellData } from "@/components/shell/shell-data"
import { EXTENSIONS_CHANGED, extensionModules, matchModule, moduleByTitle, navForShell } from "@/lib/nav"
import { categoryForBusiness } from "@/lib/retail-category"
import { accountReturnHref } from "@/lib/account-return"
import { useDeskPathname } from "@/components/preview/preview-mode"
import { deskHref, deskPathname } from "@/lib/desk-path"
import { resolveShell } from "@/lib/shell"
import type { BusinessShellData } from "@/lib/shell-data"
import { createClient } from "@/lib/supabase/client"
import {
  BoxesIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  MonitorIcon,
  PackageIcon,
  TruckIcon,
  LayoutGridIcon,
  PieChartIcon,
  PuzzleIcon,
  MegaphoneIcon,
  ScrollTextIcon,
  Settings2Icon,
  ShieldIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react"

const sectionIcons: Record<string, LucideIcon> = {
  Home: LayoutDashboardIcon,
  "Point of Sale": MonitorIcon,
  Customers: UsersIcon,
  Procurement: TruckIcon,
  Products: PackageIcon,
  Inventory: BoxesIcon,
  Marketing: MegaphoneIcon,
  Financials: LandmarkIcon,
  Analytics: PieChartIcon,
  Reports: ScrollTextIcon,
  Apps: LayoutGridIcon,
  Admin: ShieldIcon,
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function connectedFrom(businessId: string | null, capabilities: string[]) {
  if (!businessId) return new Set<string>()
  const enabled = new Set(capabilities)
  return new Set(
    extensionModules(businessId)
      .filter((module) => module.keys.every((key) => enabled.has(key)))
      .map((module) => module.id),
  )
}

function matchingShellBusiness(businessKey: string | null, business: BusinessShellData | null) {
  if (!businessKey || !business) return null
  if (business.record.slug !== businessKey && business.record.id !== businessKey) return null
  return business
}

function SidebarNavFallback() {
  return (
    <SidebarHeader>
      <div className="h-12 rounded-lg bg-sidebar-accent/50" />
    </SidebarHeader>
  )
}

function SidebarNav() {
  const pathname = useDeskPathname()
  const router = useRouter()
  const shell = resolveShell(pathname)
  const shellData = useShellData()
  const listed = shellData.businesses
  const category = categoryForBusiness(shell.businessId, listed, shellData.business?.record)
  const seededBusiness = matchingShellBusiness(shell.businessId, shellData.business)
  const [loaded, setLoaded] = React.useState<{ key: string; ids: Set<string> } | null>(null)
  const connected =
    !shell.businessId
      ? new Set<string>()
      : loaded?.key === shell.businessId
        ? loaded.ids
        : connectedFrom(shell.businessId, seededBusiness?.capabilities ?? [])
  const business = shell.businessId
    ? listed.find((item) => item.id === shell.businessId) ?? null
    : null

  React.useEffect(() => {
    if (!shell.businessId) return
    const businessKey = shell.businessId
    const seeded = matchingShellBusiness(businessKey, shellData.business)
    let stopped = false
    const supabase = createClient()
    async function load() {
      const current = matchingShellBusiness(businessKey, shellData.business)?.record
      let businessId = current?.id ?? null
      if (!businessId) {
        const query = supabase.from("businesses").select("id")
        const lookup = uuidPattern.test(businessKey)
          ? await query.eq("id", businessKey).maybeSingle()
          : await query.eq("slug", businessKey).maybeSingle()
        businessId = lookup.data?.id ?? null
      }
      if (stopped) return
      if (!businessId) {
        setLoaded({ key: businessKey, ids: new Set() })
        return
      }
      const caps = await supabase
        .from("business_capabilities")
        .select("capability_key, enabled")
        .eq("business_id", businessId)
      if (stopped) return
      const enabled = (caps.data ?? []).filter((row) => row.enabled).map((row) => row.capability_key)
      setLoaded({ key: businessKey, ids: connectedFrom(businessKey, enabled) })
    }
    if (!seeded) void load()
    const onChange = () => void load()
    window.addEventListener(EXTENSIONS_CHANGED, onChange)
    return () => {
      stopped = true
      window.removeEventListener(EXTENSIONS_CHANGED, onChange)
    }
  }, [shell.businessId, shellData.business])

  const sections =
    shell.layer === "home" || shell.layer === "settings" || shell.layer === "admin"
      ? navForShell({ ...shell, retailCategory: category })
      : []
  const label =
    shell.layer === "settings" ? "Business settings" : shell.layer === "admin" ? "Admin" : "Home"

  const routeModule = matchModule(pathname, shell.businessId, category)
  const [trackedPath, setTrackedPath] = React.useState(pathname)
  const [pane, setPane] = React.useState<{ title: string } | "root" | null>(null)
  const [motionDirection, setMotionDirection] = React.useState<"idle" | "forward" | "back">("idle")
  if (pathname !== trackedPath) {
    setTrackedPath(pathname)
    setPane(null)
    setMotionDirection("idle")
  }

  const picked = pane && pane !== "root" ? moduleByTitle(shell.businessId, pane.title, category) : null
  const catalogueOpen = routeModule?.id === "apps"
  const displayed =
    pane === "root" ||
    (pane === null &&
      (catalogueOpen ||
        routeModule?.title === "Customers" ||
        routeModule?.title === "Reports"))
      ? null
      : (picked ?? (pane === null ? routeModule : null))

  function openModule(title: string) {
    setMotionDirection("forward")
    setPane({ title })
    if (title === "Products" || title === "Inventory") {
      const href = moduleByTitle(shell.businessId, title, category)?.items[0]?.href
      if (href) router.push(deskHref(href, pathname))
    }
  }

  function showRoot() {
    if (displayed?.id === "account") {
      router.push(accountReturnHref())
      return
    }
    setMotionDirection("back")
    setPane("root")
  }

  const mainSections = sections.filter((section) => section.title !== "Business settings")
  const settingsSection = sections.find((section) => section.title === "Business settings")
  const navMain = mainSections.map((section) => {
    const Icon = sectionIcons[section.title] ?? Settings2Icon
    const dedicated =
      section.title === "Point of Sale" ||
      section.title === "Products" ||
      section.title === "Inventory" ||
      section.title === "Marketing"
    const direct =
      section.title === "Home" ||
      section.title === "Customers" ||
      section.title === "Analytics" ||
      section.title === "Reports"
    const dropdown = !direct && !dedicated
    return {
      title: section.title,
      url: deskHref(section.items[0]?.href ?? "#", pathname),
      icon: <Icon />,
      drill: dedicated,
      isActive:
        (direct && section.title !== "Home") || dedicated || dropdown
          ? routeModule?.title === section.title
          : undefined,
      onSelect: dedicated ? () => openModule(section.title) : undefined,
      items: dropdown
        ? section.items.map((item) => ({
            title: item.label,
            url: deskHref(item.href, pathname),
          }))
        : undefined,
    }
  })
  const connectedModules = (shell.businessId ? extensionModules(shell.businessId) : []).filter((module) =>
    connected.has(module.id),
  )
  const mainApps = connectedModules.map((module) => {
    const Icon = sectionIcons[module.title] ?? PuzzleIcon
    const drills = module.drill !== false
    return {
      title: module.title,
      url: deskHref(module.items[0]?.href ?? "#", pathname),
      icon: <Icon />,
      drill: drills,
      isActive: routeModule?.title === module.title,
      onSelect: drills ? () => openModule(module.title) : undefined,
    }
  })
  const reduceMotion = useReducedMotion()
  const slide =
    reduceMotion || motionDirection === "idle" ? false : { opacity: 0, x: motionDirection === "forward" ? 16 : -16 }

  return (
    <>
      <SidebarHeader>
        <LayerSwitcher
          layer={shell.layer}
          business={business}
          businesses={listed}
          pathname={pathname}
        />
      </SidebarHeader>
      <SidebarContent className="overflow-x-hidden">
        <motion.div
          key={displayed?.id ?? "root"}
          initial={slide}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {displayed ? (
            <NavModule module={displayed} onBack={showRoot} />
          ) : (
            <>
              {navMain.length > 0 || mainApps.length > 0 ? (
                <NavMain label={label} items={[...navMain, ...mainApps]} />
              ) : null}
              {shell.layer === "home" && shell.businessId ? <NavShortcuts businessKey={shell.businessId} /> : null}
            </>
          )}
        </motion.div>
      </SidebarContent>
      {displayed?.id !== "settings" && ((shell.layer === "home" && shell.businessId) || settingsSection) ? (
        <SidebarFooter>
          {shell.layer === "home" && shell.businessId ? (
            <NavMain
              items={[
                {
                  title: "Apps",
                  url: deskHref(`/app/${shell.businessId}/apps`, pathname),
                  icon: <LayoutGridIcon />,
                  isActive: routeModule?.id === "apps",
                },
              ]}
            />
          ) : null}
          {settingsSection && displayed?.id !== "settings" ? (
            <NavMain
              items={[
                {
                  title: settingsSection.title,
                  url: deskHref(settingsSection.items[0]?.href ?? "#", pathname),
                  icon: <Settings2Icon />,
                  drill: true,
                  isActive: routeModule?.id === "settings",
                  onSelect: () => openModule(settingsSection.title),
                },
              ]}
            />
          ) : null}
        </SidebarFooter>
      ) : null}
    </>
  )
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = useDeskPathname()
  const path = deskPathname(pathname).split("?")[0]?.replace(/\/$/, "") || "/"
  if (
    path === "/app" ||
    path.startsWith("/app/setup") ||
    path === "/app/account" ||
    path.startsWith("/app/account/")
  ) {
    return null
  }
  return (
    <Sidebar collapsible="icon" {...props}>
      <Suspense fallback={<SidebarNavFallback />}>
        <SidebarNav />
      </Suspense>
      <SidebarRail />
    </Sidebar>
  )
}
