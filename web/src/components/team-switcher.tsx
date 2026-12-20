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
  const subtitle = layer === "admin" ? "Owner" : (business?.organization || "Organization")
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
  const currentOrganization = business?.organizationId ?? business?.organization
  const inCompany = currentOrganization
    ? businesses.filter((item) => (item.organizationId ?? item.organization) === currentOrganization)
    : businesses
  const listed =
    business && !inCompany.some((item) => item.id === business.id) ? [business, ...inCompany] : inCompany
  const organizations = new Map<string, BusinessGroup>()
  for (const item of listed) {
    const id = item.organizationId ?? item.organization ?? item.id
    const group = organizations.get(id) ?? {
      id,
      name: item.organization || "Organization",
      businesses: [],
    }
    group.businesses.push(item)
    organizations.set(id, group)
  }
  return [...organizations.values()].sort((left, right) => {
    if (left.id === currentOrganization) return -1
    if (right.id === currentOrganization) return 1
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
          {groups.map((organization) => (
            <DropdownMenuGroup key={organization.id}>
              <DropdownMenuLabel className="text-xs text-muted-foreground">{organization.name}</DropdownMenuLabel>
              {organization.businesses.map((item) => (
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
      .select("name, slug, organization_id, organizations(name)")
      .order("name")
      .then(({ data, error }) => {
        if (error || !data) {
          setListed([])
          return
        }
        setListed(
          data.map((row) => {
            const organization = Array.isArray(row.organizations) ? row.organizations[0] : row.organizations
            return {
              ...presentBusiness(row),
              organizationId: row.organization_id,
              organization: organization?.name ?? "",
            }
          }),
        )
      })
  }, [])

  const business = listed.find((item) => item.id === businessKey) ?? null
  const title = business?.name ?? "Business"
  const subtitle = business?.organization || "Organization"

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
