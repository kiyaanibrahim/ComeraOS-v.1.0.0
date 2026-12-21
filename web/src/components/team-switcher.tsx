"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { presentBusiness, type Business } from "@/lib/businesses"
import { createClient } from "@/lib/supabase/client"
import { withBusiness, type ShellLayer } from "@/lib/shell"
import {
  ChevronsUpDownIcon,
  GalleryVerticalEndIcon,
  LayoutDashboardIcon,
  OrbitIcon,
  ShieldIcon,
} from "lucide-react"

function logoFor(layer: ShellLayer) {
  if (layer === "home") return <LayoutDashboardIcon />
  if (layer === "settings") return <OrbitIcon />
  if (layer === "admin") return <ShieldIcon />
  return <GalleryVerticalEndIcon />
}

export function LayerSwitcher({
  layer,
  business,
  businesses,
  pathname,
}: {
  layer: ShellLayer
  business: Business | null
  businesses: Business[]
  pathname: string
}) {
  const { isMobile } = useSidebar()

  if (layer === "businesses" || layer === "account") {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            size="lg"
            isActive={pathname === "/app"}
            render={<Link href="/app" />}
          >
            <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              <GalleryVerticalEndIcon />
            </div>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">Business portfolio</span>
              <span className="truncate text-xs">All businesses</span>
            </div>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  const title = layer === "admin" ? "Admin" : (business?.name ?? "Business")
  const subtitle = layer === "admin" ? "Owner" : (business?.company || "Company")
  const grouped = groupBusinesses(business, businesses)

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
              />
            }
          >
            <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              {logoFor(layer)}
            </div>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{title}</span>
              <span className="truncate text-xs">{subtitle}</span>
            </div>
            <ChevronsUpDownIcon className="ml-auto" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-fit"
            align="start"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
          >
            <SwitcherMenu layer={layer} business={business} groups={grouped} pathname={pathname} />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

type BusinessGroup = { id: string; name: string; businesses: Business[] }

function groupBusinesses(business: Business | null, businesses: Business[]) {
  const currentCompany = business?.companyId ?? business?.company
  const inCompany = currentCompany
    ? businesses.filter((item) => (item.companyId ?? item.company) === currentCompany)
    : businesses
  const listed =
    business && !inCompany.some((item) => item.id === business.id) ? [business, ...inCompany] : inCompany
  const companies = new Map<string, BusinessGroup>()
  for (const item of listed) {
    const id = item.companyId ?? item.company ?? item.id
    const group = companies.get(id) ?? {
      id,
      name: item.company || "Company",
      businesses: [],
    }
    group.businesses.push(item)
    companies.set(id, group)
  }
  return [...companies.values()].sort((left, right) => {
    if (left.id === currentCompany) return -1
    if (right.id === currentCompany) return 1
    return left.name.localeCompare(right.name)
  })
}

function SwitcherMenu({
  layer,
  business,
  groups,
  pathname,
}: {
  layer: ShellLayer
  business: Business | null
  groups: BusinessGroup[]
  pathname: string
}) {
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href="/app" />}>
          <GalleryVerticalEndIcon />
          Business portfolio
        </DropdownMenuItem>
        {layer === "settings" && business ? (
          <DropdownMenuItem render={<Link href={`/app/${business.id}`} />}>
            <LayoutDashboardIcon />
            Back to business
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuGroup>
      {layer !== "admin" && business ? (
        <>
          <DropdownMenuSeparator />
          {groups.map((company) => (
            <DropdownMenuGroup key={company.id}>
              <DropdownMenuLabel className="text-xs text-muted-foreground">{company.name}</DropdownMenuLabel>
              {company.businesses.map((item) => (
                <DropdownMenuItem key={item.id} render={<Link href={withBusiness(pathname, business.id, item.id)} />}>
                  <span className="truncate">{item.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ))}
        </>
      ) : null}
    </>
  )
}

export function HomeBusinessSwitcher({ businessKey }: { businessKey: string }) {
  const pathname = usePathname()
  const [listed, setListed] = useState<Business[]>([])

  useEffect(() => {
    const supabase = createClient()
    void supabase
      .from("businesses")
      .select("name, slug, company_id, companies(name)")
      .order("name")
      .then(({ data, error }) => {
        if (error || !data) {
          setListed([])
          return
        }
        setListed(
          data.map((row) => {
            const company = Array.isArray(row.companies) ? row.companies[0] : row.companies
            return {
              ...presentBusiness(row),
              companyId: row.company_id,
              company: company?.name ?? "",
            }
          }),
        )
      })
  }, [])

  const business = listed.find((item) => item.id === businessKey) ?? null
  const title = business?.name ?? "Business"
  const subtitle = business?.company || "Company"

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" className="h-auto w-full justify-start px-2 py-1.5" aria-label="Business" />
        }
      >
        <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <LayoutDashboardIcon className="size-3.5" />
        </span>
        <span className="grid min-w-0 text-left leading-tight">
          <span className="truncate text-sm font-medium">{title}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{subtitle}</span>
        </span>
        <ChevronsUpDownIcon className="ml-1 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom" sideOffset={4} className="w-fit">
        <SwitcherMenu layer="home" business={business} groups={groupBusinesses(business, listed)} pathname={pathname} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
