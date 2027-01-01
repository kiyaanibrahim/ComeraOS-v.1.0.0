import { PublicStore } from "@/lib/storefront/page"

export default async function StoreBlog({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ preview?: string }>
}) {
  const { slug } = await params
  const query = await searchParams
  return <PublicStore slug={slug} template="blog" path="/blog" preview={query.preview === "1"} />
}
