import { redirect } from "next/navigation"

import HomePage from "@/app/(os)/app/[businessId]/page"
import AnalyticsPage from "@/app/(os)/app/[businessId]/analytics/page"
import AnalyticsBrandsPage from "@/app/(os)/app/[businessId]/analytics/brands/page"
import AnalyticsCategoriesPage from "@/app/(os)/app/[businessId]/analytics/categories/page"
import AnalyticsCustomersPage from "@/app/(os)/app/[businessId]/analytics/customers/page"
import AnalyticsHourlyPage from "@/app/(os)/app/[businessId]/analytics/hourly/page"
import AnalyticsInventoryPage from "@/app/(os)/app/[businessId]/analytics/inventory/page"
import AnalyticsLocationsPage from "@/app/(os)/app/[businessId]/analytics/locations/page"
import AnalyticsPaymentsPage from "@/app/(os)/app/[businessId]/analytics/payments/page"
import AnalyticsProductsPage from "@/app/(os)/app/[businessId]/analytics/products/page"
import AnalyticsStaffPage from "@/app/(os)/app/[businessId]/analytics/staff/page"
import AnalyticsSuppliersPage from "@/app/(os)/app/[businessId]/analytics/suppliers/page"
import AppsPage from "@/app/(os)/app/[businessId]/apps/page"
import BatchesPage from "@/app/(os)/app/[businessId]/batches/page"
import CategoriesPage from "@/app/(os)/app/[businessId]/categories/page"
import CrmPage from "@/app/(os)/app/[businessId]/crm/page"
import AccountingPage from "@/app/(os)/app/[businessId]/financials/accounting/page"
import CapitalPage from "@/app/(os)/app/[businessId]/financials/capital/page"
import ExpensesPage from "@/app/(os)/app/[businessId]/financials/expenses/page"
import PurchasingPage from "@/app/(os)/app/[businessId]/financials/purchasing/page"
import RevenuePage from "@/app/(os)/app/[businessId]/financials/revenue/page"
import HelpPage from "@/app/(os)/app/[businessId]/help/page"
import InventoryPage from "@/app/(os)/app/[businessId]/inventory/page"
import AdjustmentsPage from "@/app/(os)/app/[businessId]/inventory/adjustments/page"
import CountsPage from "@/app/(os)/app/[businessId]/inventory/counts/page"
import SuppliersPage from "@/app/(os)/app/[businessId]/inventory/suppliers/page"
import TransfersPage from "@/app/(os)/app/[businessId]/inventory/transfers/page"
import MarketingPage from "@/app/(os)/app/[businessId]/marketing/page"
import MarketingAnalyticsPage from "@/app/(os)/app/[businessId]/marketing/analytics/page"
import MarketingBlogPage from "@/app/(os)/app/[businessId]/marketing/blog/page"
import MarketingArticlePage from "@/app/(os)/app/[businessId]/marketing/blog/[articleId]/page"
import MarketingCampaignsPage from "@/app/(os)/app/[businessId]/marketing/campaigns/page"
import MarketingEditorPage from "@/app/(os)/app/[businessId]/marketing/editor/page"
import MarketingFilesPage from "@/app/(os)/app/[businessId]/marketing/files/page"
import MarketingNavigationPage from "@/app/(os)/app/[businessId]/marketing/navigation/page"
import MarketingPagesPage from "@/app/(os)/app/[businessId]/marketing/pages/page"
import MarketingPageEditor from "@/app/(os)/app/[businessId]/marketing/pages/[pageId]/page"
import MarketingPreferencesPage from "@/app/(os)/app/[businessId]/marketing/preferences/page"
import MarketingThemesPage from "@/app/(os)/app/[businessId]/marketing/themes/page"
import OnlinePage from "@/app/(os)/app/[businessId]/online/page"
import PosPage from "@/app/(os)/app/[businessId]/pos/page"
import PosBillsPage from "@/app/(os)/app/[businessId]/pos/bills/page"
import PosRegisterPage from "@/app/(os)/app/[businessId]/pos/register/page"
import PosSessionsPage from "@/app/(os)/app/[businessId]/pos/sessions/page"
import ProcurementPage from "@/app/(os)/app/[businessId]/procurement/page"
import ProcurementDraftsPage from "@/app/(os)/app/[businessId]/procurement/drafts/page"
import ProcurementNewPage from "@/app/(os)/app/[businessId]/procurement/new/page"
import ShipmentPage from "@/app/(os)/app/[businessId]/procurement/[shipmentId]/page"
import ShipmentEditPage from "@/app/(os)/app/[businessId]/procurement/[shipmentId]/edit/page"
import ProductsPage from "@/app/(os)/app/[businessId]/products/page"
import QuotesPage from "@/app/(os)/app/[businessId]/quotes/page"
import ReportingPage from "@/app/(os)/app/[businessId]/reporting/page"
import SettingsPage from "@/app/(os)/app/[businessId]/settings/page"
import BillingPage from "@/app/(os)/app/[businessId]/settings/billing/page"
import CreditPage from "@/app/(os)/app/[businessId]/settings/credit/page"
import DutyPage from "@/app/(os)/app/[businessId]/settings/duty/page"
import LocationsPage from "@/app/(os)/app/[businessId]/settings/locations/page"
import PrintTemplatesPage from "@/app/(os)/app/[businessId]/settings/print-templates/page"
import RegistersPage from "@/app/(os)/app/[businessId]/settings/registers/page"
import BusinessConfigPage from "@/app/(os)/app/[businessId]/settings/settings/page"
import StaffPage from "@/app/(os)/app/[businessId]/settings/staff/page"
import TaxesPage from "@/app/(os)/app/[businessId]/settings/taxes/page"
import { previewSlug } from "@/lib/preview/fixtures"

type Search = Promise<Record<string, string | string[] | undefined>>

function businessParams(businessId: string) {
  return Promise.resolve({ businessId })
}

export function PreviewAppPage({
  businessId,
  desk,
  searchParams,
}: {
  businessId: string
  desk: string[]
  searchParams: Search
}) {
  const key = businessId || previewSlug
  const path = desk.join("/")
  const params = businessParams(key)

  if (path === "catalog") redirect(`/preview/${key}/products`)
  if (path === "orders" || path.startsWith("orders/") || path === "bills" || path === "payments" || path === "pos/payments") {
    redirect(`/preview/${key}/pos/bills`)
  }
  if (path === "quotations" || path === "pos/quotations") redirect(`/preview/${key}/quotes`)
  if (path === "shipments" || path === "procurement/landing") redirect(`/preview/${key}/procurement`)
  if (path === "locations") redirect(`/preview/${key}/settings/locations`)
  if (path === "modules" || path === "extensions") redirect(`/preview/${key}/apps`)
  if (path.startsWith("crm/") && desk[1]) redirect(`/preview/${key}/crm?customer=${desk[1]}`)
  if (path.startsWith("reporting/") && desk[1]) redirect(`/preview/${key}/reporting?report=${encodeURIComponent(desk[1])}`)

  if (!path) return <HomePage params={params} searchParams={searchParams as Promise<{ location?: string }>} />
  if (path === "pos") return <PosPage params={params} />
  if (path === "pos/bills") return <PosBillsPage params={params} />
  if (path === "pos/register") return <PosRegisterPage params={params} />
  if (path === "pos/sessions") return <PosSessionsPage params={params} />
  if (path === "quotes") return <QuotesPage params={params} />
  if (path === "online") return <OnlinePage params={params} />
  if (path === "products") return <ProductsPage params={params} />
  if (path === "categories") return <CategoriesPage params={params} />
  if (path === "batches") return <BatchesPage params={params} />
  if (path === "inventory") return <InventoryPage params={params} />
  if (path === "inventory/transfers") return <TransfersPage params={params} />
  if (path === "inventory/counts") return <CountsPage params={params} />
  if (path === "inventory/adjustments") return <AdjustmentsPage params={params} />
  if (path === "inventory/suppliers") return <SuppliersPage params={params} />
  if (path === "procurement") return <ProcurementPage params={params} />
  if (path === "procurement/drafts") return <ProcurementDraftsPage params={params} />
  if (path === "procurement/new") return <ProcurementNewPage params={params} />
  if (desk[0] === "procurement" && desk[1] && desk[2] === "edit") {
    return <ShipmentEditPage params={Promise.resolve({ businessId: key, shipmentId: desk[1] })} />
  }
  if (desk[0] === "procurement" && desk[1]) {
    return <ShipmentPage params={Promise.resolve({ businessId: key, shipmentId: desk[1] })} />
  }
  if (path === "crm") return <CrmPage params={params} />
  if (path === "analytics") return <AnalyticsPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/products") return <AnalyticsProductsPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/brands") return <AnalyticsBrandsPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/categories") return <AnalyticsCategoriesPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/suppliers") return <AnalyticsSuppliersPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/customers") return <AnalyticsCustomersPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/inventory") return <AnalyticsInventoryPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/payments") return <AnalyticsPaymentsPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/staff") return <AnalyticsStaffPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/hourly") return <AnalyticsHourlyPage params={params} searchParams={searchParams as never} />
  if (path === "analytics/locations") return <AnalyticsLocationsPage params={params} searchParams={searchParams as never} />
  if (path === "financials/revenue") return <RevenuePage params={params} />
  if (path === "financials/expenses") return <ExpensesPage params={params} />
  if (path === "financials/capital") return <CapitalPage params={params} />
  if (path === "financials/accounting") return <AccountingPage params={params} />
  if (path === "financials/purchasing") return <PurchasingPage params={params} />
  if (path === "reporting") return <ReportingPage params={params} searchParams={searchParams as never} />
  if (path === "help") return <HelpPage params={params} />
  if (path === "apps") return <AppsPage params={params} />
  if (path === "settings") return <SettingsPage params={params} />
  if (path === "settings/staff") return <StaffPage params={params} />
  if (path === "settings/locations") return <LocationsPage params={params} />
  if (path === "settings/registers") return <RegistersPage params={params} />
  if (path === "settings/billing") return <BillingPage params={params} />
  if (path === "settings/credit") return <CreditPage params={params} />
  if (path === "settings/duty") return <DutyPage params={params} />
  if (path === "settings/taxes") return <TaxesPage params={params} />
  if (path === "settings/settings") return <BusinessConfigPage params={params} />
  if (path === "settings/print-templates") return <PrintTemplatesPage params={params} />
  if (path === "marketing") return <MarketingPage params={params} />
  if (path === "marketing/themes") return <MarketingThemesPage params={params} />
  if (path === "marketing/editor") return <MarketingEditorPage params={params} />
  if (path === "marketing/pages") return <MarketingPagesPage params={params} />
  if (desk[0] === "marketing" && desk[1] === "pages" && desk[2]) {
    return <MarketingPageEditor params={Promise.resolve({ businessId: key, pageId: desk[2] })} />
  }
  if (path === "marketing/blog") return <MarketingBlogPage params={params} />
  if (desk[0] === "marketing" && desk[1] === "blog" && desk[2]) {
    return <MarketingArticlePage params={Promise.resolve({ businessId: key, articleId: desk[2] })} />
  }
  if (path === "marketing/navigation") return <MarketingNavigationPage params={params} />
  if (path === "marketing/files") return <MarketingFilesPage params={params} />
  if (path === "marketing/analytics") return <MarketingAnalyticsPage params={params} />
  if (path === "marketing/campaigns") return <MarketingCampaignsPage params={params} />
  if (path === "marketing/preferences") return <MarketingPreferencesPage params={params} />

  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-heading text-xl font-medium tracking-tight">Harbor Counter</h1>
      <p className="text-sm text-muted-foreground">This desk is part of the live product. Open it from the sidebar to keep browsing the preview.</p>
    </div>
  )
}
