import { PublicStore } from "@/lib/storefront/page"

export default async function StoreArticle({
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
      template="article"
      path={`/blog/${handle}`}
      preview={query.preview === "1"}
      articleHandle={handle}
    />
  )
}
