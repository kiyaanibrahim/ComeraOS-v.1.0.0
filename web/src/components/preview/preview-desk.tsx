import { redirect } from "next/navigation"

import { HomeDesk } from "@/components/analytics/home-desk"
import { CrmDirectory } from "@/components/crm/crm-directory"
import { AccountingDesk } from "@/components/financials/accounting-desk"
import { CapitalDesk } from "@/components/financials/capital-desk"
import { ExpensesDesk } from "@/components/financials/expenses-desk"
import { PurchasingDesk } from "@/components/financials/purchasing-desk"
import { RevenueDesk } from "@/components/financials/revenue-desk"
import { AppsDirectory } from "@/components/floor/apps-directory"
import { HelpPage } from "@/components/floor/help-page"
import { AdjustmentsDesk } from "@/components/inventory/adjustments-desk"
import { BatchDesk } from "@/components/inventory/batch-desk"
import { CountsDesk } from "@/components/inventory/counts-desk"
import { InventoryDesk } from "@/components/inventory/inventory-desk"
import { SuppliersDesk } from "@/components/inventory/suppliers-desk"
import { TransfersDesk } from "@/components/inventory/transfers-desk"
import { PosBills } from "@/components/pos/pos-bills"
import { PosDesk } from "@/components/pos/pos-desk"
import { PosQuotations } from "@/components/pos/pos-quotations"
import { PosRegister } from "@/components/pos/pos-register"
import { PosSessions } from "@/components/pos/pos-sessions"
import { PreviewAnalytics } from "@/components/preview/preview-analytics"
import { ShipmentTracker } from "@/components/procurement/shipment-tracker"
import { CategoryDesk } from "@/components/products/category-desk"
import { ProductDesk } from "@/components/products/product-desk"
import { LocationsDesk } from "@/components/settings/locations-desk"
import { RegistersDesk } from "@/components/settings/registers-desk"
import { SettingsOverview } from "@/components/settings/settings-overview"
import { StaffDesk } from "@/components/settings/staff-desk"
import {
  previewHomeSnapshot,
  previewInventoryCatalog,
  previewPosCatalog,
  previewProductCatalog,
  previewSlug,
} from "@/lib/preview/fixtures"

export function PreviewDesk({ businessId, desk }: { businessId: string; desk: string[] }) {
  const path = desk.join("/")
  const key = businessId || previewSlug

  if (path === "shipments" || path === "procurement/landing" || path === "locations") {
    redirect(`/preview/${key}/${path === "locations" ? "settings/locations" : "procurement"}`)
  }
  if (path.startsWith("crm/") && desk[1]) {
    redirect(`/preview/${key}/crm?customer=${desk[1]}`)
  }

  if (!path) return <HomeDesk snapshot={previewHomeSnapshot()} />
  if (path === "pos") return <PosDesk businessKey={key} initial={previewPosCatalog()} />
  if (path === "pos/bills") return <PosBills businessKey={key} />
  if (path === "pos/register") return <PosRegister businessKey={key} />
  if (path === "pos/sessions") return <PosSessions businessKey={key} />
  if (path === "quotes") return <PosQuotations businessKey={key} />
  if (path === "products") return <ProductDesk businessKey={key} initial={previewProductCatalog()} />
  if (path === "categories") return <CategoryDesk businessKey={key} />
  if (path === "batches") return <BatchDesk businessKey={key} />
  if (path === "inventory") return <InventoryDesk businessKey={key} initial={previewInventoryCatalog()} />
  if (path === "inventory/transfers") return <TransfersDesk businessKey={key} />
  if (path === "inventory/counts") return <CountsDesk businessKey={key} />
  if (path === "inventory/adjustments") return <AdjustmentsDesk businessKey={key} />
  if (path === "inventory/suppliers") return <SuppliersDesk businessKey={key} />
  if (path === "procurement" || path.startsWith("procurement/")) return <ShipmentTracker businessKey={key} />
  if (path === "crm") return <CrmDirectory businessKey={key} />
  if (path === "analytics" || path.startsWith("analytics/")) return <PreviewAnalytics />
  if (path === "financials/revenue") return <RevenueDesk businessKey={key} />
  if (path === "financials/expenses") return <ExpensesDesk businessKey={key} />
  if (path === "financials/capital") return <CapitalDesk businessKey={key} />
  if (path === "financials/accounting") return <AccountingDesk businessKey={key} />
  if (path === "financials/purchasing") return <PurchasingDesk businessKey={key} />
  if (path === "help") return <HelpPage businessKey={key} />
  if (path === "apps") return <AppsDirectory businessKey={key} />
  if (path === "settings") return <SettingsOverview businessKey={key} />
  if (path === "settings/staff") return <StaffDesk businessKey={key} />
  if (path === "settings/locations") return <LocationsDesk businessKey={key} />
  if (path === "settings/registers") return <RegistersDesk businessKey={key} />

  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-heading text-xl font-medium tracking-tight">Harbor Counter</h1>
      <p className="text-sm text-muted-foreground">This desk is part of the live product. Open it from the sidebar to keep browsing the preview.</p>
    </div>
  )
}
