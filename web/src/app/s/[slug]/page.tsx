import { PublicStore } from "@/lib/storefront/page"

export default async function StoreHome({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ preview?: string; utm_source?: string; utm_medium?: string; utm_campaign?: string }>
}) {
  const { slug } = await params
  const query = await searchParams
  return (
    <PublicStore
      slug={slug}
      template="index"
      path="/"
      preview={query.preview === "1"}
      utmSource={query.utm_source}
      utmMedium={query.utm_medium}
      utmCampaign={query.utm_campaign}
    />
  )
}
