export type ReportFilter = "day" | "range" | "snapshot" | "expiry" | "expired-from"

export type ReportFormatKind = "PDF" | "CSV" | "XLSX"

export type ReportFormat = {
  id: string
  kind: ReportFormatKind
  label: string
}

export type ReportFieldId =
  | "day"
  | "period"
  | "expiryPeriod"
  | "expiredFrom"
  | "outlet"
  | "locations"
  | "outlets"
  | "categories"
  | "brands"
  | "supplier"
  | "customer"
  | "user"
  | "tin"
  | "stockAvailability"
  | "stockChangeTypes"
  | "stocks"
  | "deletedProducts"
  | "reportType"
  | "goodsFrom"
  | "goodsTo"
  | "transferStatuses"
  | "purchaseOrderStatus"
  | "billTypes"
  | "billSubTypes"
  | "dateType"
  | "dateInclusive"

export type ReportField = {
  id: ReportFieldId
  label: string
  optional?: boolean
  missing?: string
}

export type ReportDef = {
  slug: string
  title: string
  description: string
  filter: ReportFilter
  fields: ReportField[]
  formats: ReportFormat[]
  missing?: string[]
}

export type ReportGroup = {
  title: string
  reports: ReportDef[]
}

const pdf = (id: string, label: string): ReportFormat => ({ id, kind: "PDF", label })
const csv = (id: string, label: string): ReportFormat => ({ id, kind: "CSV", label })
const xlsx = (id: string, label: string): ReportFormat => ({ id, kind: "XLSX", label })

const field = (id: ReportFieldId, label: string, extra?: Omit<ReportField, "id" | "label">): ReportField => ({
  id,
  label,
  ...extra,
})

export const reportGroups: ReportGroup[] = [
  {
    title: "Sales",
    reports: [
      {
        slug: "day-summary",
        title: "Day Summary Reports",
        description: "Sales, Payments, Register reports for a day",
        filter: "day",
        fields: [field("day", "Date"), field("outlet", "Outlet")],
        formats: [
          pdf("summary", "Summary"),
          pdf("summary-without-sessions", "Summary without Session details"),
          pdf("summary-detailed", "Summary Detailed"),
          pdf("sales-detailed", "Sales Detailed"),
          csv("register-sessions", "Register Sessions"),
          csv("session-payments", "Register Session Payment Summaries"),
          csv("payments", "Payments"),
          csv("sales", "Sales"),
          csv("products", "Products"),
        ],
        missing: [
          "Parent bill is not stored.",
          "Plastic bag fee is not stored. The tax_plastic-bag-fee column is 0.",
          "There is no FOC flag. Zero-total completed bills are used as a stand-in.",
        ],
      },
      {
        slug: "product-sales",
        title: "Product Sales Report",
        description: "Sales summary by products",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("outlet", "Outlet"),
          field("billTypes", "Bill Types", { missing: "Bills have no type field." }),
          field("billSubTypes", "Bill Sub Types", { optional: true, missing: "Bills have no sub type field." }),
        ],
        formats: [pdf("product-sales", "Product Sales"), csv("product-sales", "Product Sales")],
        missing: [
          "Bill type and bill sub type are not stored on sales.",
          "Line discounts are not stored. Bill discount is shared across products by sales amount.",
        ],
      },
      {
        slug: "period-sales",
        title: "Period Sales Reports",
        description: "Various sales reports for given period",
        filter: "range",
        fields: [field("period", "Period"), field("outlet", "Outlet"), field("user", "User", { optional: true })],
        formats: [
          pdf("summary", "Summary"),
          pdf("bills", "Bills"),
          pdf("bill-details", "Bill Details"),
          pdf("hourly-sales", "Hourly Sales"),
          csv("sales", "Sales"),
        ],
        missing: [
          "Parent bill, PO number, bill type, tags, employee, due date, and covers are not stored.",
          "Plastic bag fee and total fee are not stored. Those columns are 0.",
          "Line discount is not stored. The Line Discount column is 0.",
        ],
      },
      {
        slug: "customer-sales",
        title: "Customer Sales Report",
        description: "Sales by customers",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("billTypes", "Bill Types", { missing: "Bills have no type field." }),
          field("billSubTypes", "Bill Sub Types", { optional: true, missing: "Bills have no sub type field." }),
          field("outlet", "Outlet"),
        ],
        formats: [pdf("customer-summary", "Customer wise Summary"), csv("customer-summary", "Customer Wise Summary")],
        missing: [
          "Bill type and bill sub type are not stored on sales.",
          "Customer birthday, loyalty program, and loyalty points are not stored.",
        ],
      },
      {
        slug: "outstanding-bills",
        title: "Outstanding Bills Report",
        description: "Unsettled sales bills (Credit Sales, Layaway Bills)",
        filter: "snapshot",
        fields: [
          field("dateType", "Date Type", { optional: true }),
          field("dateInclusive", "Date Inclusive"),
          field("locations", "Locations"),
          field("customer", "Customer", { optional: true }),
        ],
        formats: [
          pdf("outstanding-bills", "Outstanding Bills"),
          pdf("outstanding-by-customer", "Outstanding By Customer"),
          csv("outstanding-bills", "Outstanding Bills"),
          csv("outstanding-bills-details", "Outstanding Bills Details"),
          csv("outstanding-by-customer", "Outstanding By Customer"),
        ],
        missing: [
          "Layaway bill status is not stored. Outstanding bills use open credit bills.",
          "Due date, due status, and days overdue are not stored.",
        ],
      },
      {
        slug: "sales-void",
        title: "Sales Void Report",
        description: "Reports of voided invoices",
        filter: "range",
        fields: [field("period", "Period"), field("outlet", "Outlet")],
        formats: [pdf("voided-sales", "Voided Sales"), pdf("all-voids", "All Voids Bills")],
        missing: ["Void reason is not stored on orders. Voided By uses the user who created the bill."],
      },
      {
        slug: "foc-bills",
        title: "FOC Bills Report",
        description: "Details of all FOC bills",
        filter: "range",
        fields: [field("period", "Period"), field("outlet", "Outlet")],
        formats: [
          pdf("foc-summary-customer", "Summary - By Customer"),
          pdf("foc-bill-details-customer", "Bill Details - By Customer"),
          pdf("foc-bills", "Bills"),
          csv("foc-bill-details", "Bill Details"),
          csv("foc-bills", "Bills"),
        ],
        missing: ["There is no FOC flag. Zero-total completed bills are used as a stand-in."],
      },
    ],
  },
  {
    title: "Taxes and Fees",
    reports: [
      {
        slug: "tax-fees",
        title: "Tax and Fees Report",
        description: "Report for taxes collected and fees charged.",
        filter: "range",
        fields: [field("period", "Period"), field("outlets", "Outlets")],
        formats: [pdf("summary", "Summary")],
        missing: ["Plastic bag fee is not stored. The Plastic Bag Fee column is blank."],
      },
      {
        slug: "mira-tax",
        title: "MIRA Tax Report",
        description: "Reports required for MIRA - Maldives",
        filter: "range",
        fields: [field("tin", "TIN Number"), field("period", "Period")],
        formats: [
          pdf("summary", "Summary"),
          pdf("output-invoices", "Output - Tax Invoices"),
          pdf("input-claimable", "Input - Claimable Purchases"),
          pdf("input-unclaimable", "Input - Unclaimable Purchases"),
          xlsx("output-statement", "Output - Tax Statement"),
          xlsx("input-statement", "Input - Statement"),
        ],
        missing: [
          "TIN comes from business settings tax ID.",
          "Purchases have no claimable or unclaimable input-tax flag.",
        ],
      },
    ],
  },
  {
    title: "Inventory",
    reports: [
      {
        slug: "inventory-overview",
        title: "Inventory Overview",
        description: "Inventory overview as of today",
        filter: "snapshot",
        fields: [
          field("outlet", "Outlet"),
          field("brands", "Brands", { optional: true }),
          field("categories", "Categories", { optional: true }),
          field("stockAvailability", "Stock Availability"),
        ],
        formats: [pdf("inventory", "Inventory PDF"), csv("inventory", "Inventory CSV")],
        missing: ["Serialized inventory is not stored. The Serialized Inventory column is 0. Unit Scale uses pack size when present."],
      },
      {
        slug: "inventory-changes-summary",
        title: "Inventory Changes Summary",
        description: "Summary of all inventory changes by type in a period",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("outlet", "Outlet"),
          field("categories", "Categories", { optional: true }),
          field("deletedProducts", "Deleted products", { optional: true }),
        ],
        formats: [pdf("summary", "Summary")],
        missing: ["Cost price change history is not stored. Cost Price Changes is 0."],
      },
      {
        slug: "inventory-changes",
        title: "Inventory Changes Report",
        description: "Report of all inventory changes for products in a given date range",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("outlet", "Outlet"),
          field("stocks", "Stocks"),
          field("categories", "Categories", { optional: true }),
          field("deletedProducts", "Deleted products", { optional: true }),
        ],
        formats: [
          pdf("summary", "Summary"),
          csv("summary", "Summary"),
          pdf("adjustments", "Adjustments Breakdown"),
          csv("adjustments", "Adjustments Breakdown"),
        ],
        missing: [
          "Cost price change history is not stored. Cost Price Changes_value is 0.",
          "Recipe consume and recipe prepared movements appear only when those inventory reasons exist.",
        ],
      },
      {
        slug: "detailed-inventory-changes",
        title: "Detailed Inventory Changes",
        description: "Detailed line by line changes to stock",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("outlets", "Outlets"),
          field("stockChangeTypes", "Stock Change Types"),
          field("categories", "Categories", { optional: true }),
          field("deletedProducts", "Deleted products", { optional: true }),
        ],
        formats: [pdf("summary", "Summary"), csv("summary", "Summary")],
        missing: ["Unit cost uses the current product cost. Historical movement cost is not stored."],
      },
      {
        slug: "inventory-aging",
        title: "Inventory Aging Report",
        description: "Overview of your inventory value by age",
        filter: "snapshot",
        fields: [field("reportType", "Report Type"), field("categories", "Categories", { optional: true })],
        formats: [pdf("annual-aging", "Annual Aging Report"), csv("annual-aging", "Annual Aging Report")],
        missing: ["Stock age uses the first inbound movement for each product. Ewity variant IDs are not stored; product IDs are used."],
      },
      {
        slug: "location-low-stock",
        title: "Location Low Stock Report",
        description: "Report of stocks below reorder limit at location",
        filter: "snapshot",
        fields: [field("outlet", "Outlet")],
        formats: [pdf("report", "PDF Report"), csv("report", "CSV Report")],
      },
      {
        slug: "company-low-stock",
        title: "Company Low Stock Report",
        description: "Report of stocks below reorder limit company wide",
        filter: "snapshot",
        fields: [],
        formats: [pdf("report", "PDF Report"), csv("report", "CSV Report")],
      },
      {
        slug: "batch-expiry",
        title: "Batch Expiry",
        description: "Report of batches expiring in given period",
        filter: "expiry",
        fields: [field("expiryPeriod", "Expiry Period"), field("locations", "Locations")],
        formats: [pdf("report", "PDF Report"), csv("report", "CSV Report")],
      },
      {
        slug: "batch-expired",
        title: "Batch Expired Stock Report",
        description: "Report of all items which are currently in stock and has expired",
        filter: "expired-from",
        fields: [field("expiredFrom", "Expired From"), field("locations", "Locations")],
        formats: [pdf("report", "PDF Report"), csv("report", "CSV Report")],
      },
      {
        slug: "in-stock-batch",
        title: "In Stock Batch Report",
        description: "Report of batches which are currently in stock",
        filter: "snapshot",
        fields: [field("locations", "Locations")],
        formats: [pdf("report", "PDF Report"), csv("report", "CSV Report")],
      },
    ],
  },
  {
    title: "Transfers",
    reports: [
      {
        slug: "period-transfer-requests",
        title: "Period Transfer Requests",
        description: "Report of transfer requests between outlets",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("goodsFrom", "Goods From"),
          field("goodsTo", "Goods To"),
          field("transferStatuses", "Transfer Request Statuses"),
        ],
        formats: [pdf("transfer-requests", "Transfer Requests")],
        missing: [
          "There is no transfer-request table. Immediate transfer in and transfer out movements are listed instead.",
        ],
      },
      {
        slug: "period-transfer-issues",
        title: "Period Transfer Issues",
        description: "All transfers issued between outlets",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("goodsFrom", "Goods From"),
          field("goodsTo", "Goods To"),
          field("categories", "Categories", { optional: true }),
        ],
        formats: [
          pdf("transfer-issues", "Transfer Issues"),
          pdf("transfer-issues-details", "Transfer Issues Details"),
          pdf("product-summary", "Product wise Summary"),
          csv("transfer-issues-details", "Transfer Issues Details"),
          csv("product-summary", "Product wise Summary"),
        ],
        missing: ["Transfer request numbers and remarks are not stored. Immediate transfer movements are listed instead."],
      },
    ],
  },
  {
    title: "Purchasing",
    reports: [
      {
        slug: "purchase-overview",
        title: "Purchase Overview",
        description: "Overview of products purchased in period",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("locations", "Locations"),
          field("categories", "Categories", { optional: true }),
          field("supplier", "Supplier", { optional: true }),
        ],
        formats: [pdf("overview", "Overview"), csv("overview", "Overview")],
      },
      {
        slug: "period-purchase-receive",
        title: "Period Purchase Receive Reports",
        description: "Purchase receives reports for a period",
        filter: "range",
        fields: [field("period", "Period")],
        formats: [pdf("receives", "Purchase Receives"), csv("receives", "Purchase Receives")],
        missing: [
          "Supplier invoice date, approved by, approved at, date due, and received by are not stored.",
          "Purchase tax is the difference between landing total and merchandise total.",
        ],
      },
      {
        slug: "purchase-order",
        title: "Purchase Order Report",
        description: "Purchase orders in period",
        filter: "range",
        fields: [
          field("period", "Period"),
          field("locations", "Locations"),
          field("purchaseOrderStatus", "Purchase Order Status"),
        ],
        formats: [pdf("purchase-orders", "Purchase Orders")],
        missing: ["Purchase orders have no location. Location comes from a related receive when present."],
      },
    ],
  },
  {
    title: "Product",
    reports: [
      {
        slug: "product-pricing",
        title: "Product Pricing Report",
        description: "Cost, sales price, and margin by product",
        filter: "snapshot",
        fields: [field("categories", "Categories", { optional: true }), field("brands", "Brands", { optional: true })],
        formats: [pdf("pricing", "Product Pricing"), csv("pricing", "Product Pricing")],
        missing: ["Price levels are not stored. Unit Scale uses pack size when present."],
      },
    ],
  },
  {
    title: "Online Orders",
    reports: [
      {
        slug: "order-products",
        title: "Order Products Report",
        description: "Products sold through online orders",
        filter: "range",
        fields: [field("period", "Period"), field("outlet", "Outlet")],
        formats: [pdf("order-products", "Order Products"), csv("order-products", "Order Products")],
        missing: ["Online order statuses are not stored. Orders with source online, web, storefront, or delivery are listed."],
      },
    ],
  },
  {
    title: "Employees",
    reports: [
      {
        slug: "cashier-performance",
        title: "Cashier Performance Report",
        description: "Bills created and settled by cashier",
        filter: "range",
        fields: [field("period", "Period"), field("outlet", "Outlet")],
        formats: [pdf("cashier-performance", "Cashier Performance")],
        missing: ["There is no FOC flag. Zero-total completed bills are used as a stand-in."],
      },
      {
        slug: "server-performance",
        title: "Server Performance Report",
        description: "Bills, covers, and totals by server",
        filter: "range",
        fields: [field("period", "Period"), field("outlet", "Outlet")],
        formats: [pdf("server-performance", "Server Performance"), csv("server-performance", "Server Performance")],
        missing: ["Server assignment and covers are not stored. This report stays empty until those fields exist."],
      },
    ],
  },
  {
    title: "Restaurant",
    reports: [
      {
        slug: "restaurant-voids",
        title: "Restaurant Voids Report",
        description: "Voided restaurant items",
        filter: "range",
        fields: [field("period", "Period"), field("outlet", "Outlet")],
        formats: [pdf("restaurant-voids", "Restaurant Voids")],
        missing: ["Item-level restaurant voids, quantities, and remarks are not stored. This report stays empty until those records exist."],
      },
    ],
  },
  {
    title: "Payments",
    reports: [
      {
        slug: "payments-received",
        title: "Payments Received Report",
        description: "Payments received in a period",
        filter: "range",
        fields: [field("period", "Period"), field("outlet", "Outlet")],
        formats: [pdf("summary", "Period Payments Summary"), csv("payments-received", "Payments Received")],
        missing: ["Payment number and payment note are not stored. Payment id and external reference are used instead."],
      },
    ],
  },
]

export const reportBySlug = new Map(
  reportGroups.flatMap((group) => group.reports.map((report) => [report.slug, { ...report, group: group.title }])),
)

export function reportsHref(businessKey: string, slug?: string) {
  return slug ? `/app/${businessKey}/reporting/${slug}` : `/app/${businessKey}/reporting`
}

export function reportExportHref(
  businessKey: string,
  slug: string,
  formatId: string,
  query: string,
  kind?: string,
) {
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query)
  params.set("business", businessKey)
  params.set("slug", slug)
  params.set("format", formatId)
  if (kind) params.set("kind", kind)
  return `/api/reports/export?${params.toString()}`
}
