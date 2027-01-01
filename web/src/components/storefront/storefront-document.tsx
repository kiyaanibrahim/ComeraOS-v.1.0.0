import { renderStorefront } from "@/lib/constella/render"
import type { CartLine, StorefrontPayload } from "@/lib/constella/types"
import { StorefrontBeacon } from "@/components/storefront/storefront-beacon"

export async function StorefrontDocument({
  payload,
  template,
  path,
  cart,
  productHandle,
  pageHandle,
  articleHandle,
  imageUrls,
}: {
  payload: StorefrontPayload
  template: string
  path: string
  cart: CartLine[]
  productHandle?: string
  pageHandle?: string
  articleHandle?: string
  imageUrls?: Map<string, string>
}) {
  const rendered = await renderStorefront({
    payload,
    template,
    path,
    cart,
    productHandle,
    pageHandle,
    articleHandle,
    imageUrls,
  })
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: rendered.css }} />
      {payload.preview ? (
        <div style={{ background: "#111", color: "#fff", padding: "8px 12px", fontFamily: "sans-serif", fontSize: 12 }}>
          Previewing the draft theme. Shoppers still see the published store.
        </div>
      ) : null}
      <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
      <StorefrontBeacon slug={payload.store.slug} path={path} />
    </>
  )
}
