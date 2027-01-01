import { Suspense } from "react"
import { headers } from "next/headers"
import { connection } from "next/server"
import { notFound } from "next/navigation"

import { StorefrontDocument } from "@/components/storefront/storefront-document"
import { createClient } from "@/lib/supabase/server"
import { readCart } from "@/lib/storefront/cart"
import { loadStorefront, signStorefrontImages } from "@/lib/storefront/load"

export function PublicStore(props: Parameters<typeof renderPublicStore>[0]) {
  return (
    <Suspense fallback={null}>
      <RenderPublicStore {...props} />
    </Suspense>
  )
}

async function RenderPublicStore(props: Parameters<typeof renderPublicStore>[0]) {
  return renderPublicStore(props)
}

export async function renderPublicStore({
  slug,
  template,
  path,
  preview,
  productHandle,
  pageHandle,
  articleHandle,
  utmSource,
  utmMedium,
  utmCampaign,
}: {
  slug: string
  template: string
  path: string
  preview?: boolean
  productHandle?: string
  pageHandle?: string
  articleHandle?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
}) {
  await connection()
  const payload = await loadStorefront(slug, preview)
  if (!payload) notFound()
  if (!preview && !payload.locked) {
    const supabase = await createClient()
    const headerStore = await headers()
    await supabase.rpc("record_storefront_session", {
      p_slug: slug,
      p_path: path,
      p_referrer: headerStore.get("referer") ?? "",
      p_utm_source: utmSource ?? "",
      p_utm_medium: utmMedium ?? "",
      p_utm_campaign: utmCampaign ?? "",
    })
  }
  if (payload.locked) {
    return (
      <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", fontFamily: "sans-serif" }}>
        <form action={`/s/${slug}/unlock`} method="post" style={{ display: "grid", gap: 12, width: 280 }}>
          <h1>{payload.store.title}</h1>
          <p>This store is password protected.</p>
          <input name="password" type="password" placeholder="Password" />
          <button type="submit">Enter</button>
        </form>
      </main>
    )
  }
  const [cart, imageUrls] = await Promise.all([readCart(slug), signStorefrontImages(payload)])
  return (
    <StorefrontDocument
      payload={payload}
      template={template}
      path={path}
      cart={cart}
      productHandle={productHandle}
      pageHandle={pageHandle}
      articleHandle={articleHandle}
      imageUrls={imageUrls}
    />
  )
}
