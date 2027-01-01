import { PublicStore } from "@/lib/storefront/page"

export default async function StoreProduct({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; handle: string }>
  searchParams: Promise<{ preview?: string }>
}) {
  const { slug, handle } = await params
  const query = await searchParams
  return (
    <PublicStore
      slug={slug}
      template="product"
      path={`/products/${handle}`}
      preview={query.preview === "1"}
      productHandle={handle}
    />
  )
}
