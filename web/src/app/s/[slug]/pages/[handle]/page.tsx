import { PublicStore } from "@/lib/storefront/page"

export default async function StoreCmsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; handle: string }>
  searchParams: Promise<{ preview?: string }>
}) {
  const { slug, handle } = await params
  const query = await searchParams
  return (
    <PublicStore slug={slug} template="page" path={`/pages/${handle}`} preview={query.preview === "1"} pageHandle={handle} />
  )
}
