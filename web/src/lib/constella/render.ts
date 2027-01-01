import { normalizeThemeFiles, readJsonFile, readLiquidTemplate, readTemplate, themeCss, themeLayoutSource } from "@/lib/constella/files"
import { renderConstella, renderJsonTemplate } from "@/lib/constella/engine"
import type { CartLine, StorefrontPayload, StorefrontProduct, ThemeFiles } from "@/lib/constella/types"

export type RenderRequest = {
  payload: StorefrontPayload
  template: string
  path: string
  cart: CartLine[]
  productHandle?: string
  pageHandle?: string
  articleHandle?: string
  imageUrls?: Map<string, string>
}

function storeRoot(slug: string) {
  return `/s/${slug}`
}

function publicHref(slug: string, href: string) {
  if (!href || href.startsWith("http") || href.startsWith("#")) return href
  if (href.startsWith("/s/")) return href
  return `${storeRoot(slug)}${href.startsWith("/") ? href : `/${href}`}`
}

function withImages(products: StorefrontProduct[], slug: string, imageUrls?: Map<string, string>) {
  return products.map((product) => {
    const images = (product.images ?? []).map((path) => imageUrls?.get(path) || path)
    const image = images[0] ?? ""
    return {
      ...product,
      images,
      image,
      featured_image: image ? { src: image, alt: product.title } : "",
      url: `${storeRoot(slug)}/products/${product.handle}`,
    }
  })
}

export async function renderStorefront(request: RenderRequest) {
  const { payload } = request
  const files: ThemeFiles = normalizeThemeFiles(payload.theme?.files ?? {})
  const settingsData = {
    ...readJsonFile<Record<string, unknown>>(files, "config/settings_data.json", {}),
    ...(payload.theme?.settings ?? {}),
  }
  const slug = payload.store.slug
  const products = withImages(payload.products ?? [], slug, request.imageUrls)
  const product = products.find((item) => item.handle === request.productHandle) ?? null
  const pages = (payload.pages ?? []).map((page) => ({ ...page, url: `${storeRoot(slug)}/pages/${page.handle}` }))
  const page = pages.find((item) => item.handle === request.pageHandle) ?? null
  const articles = (payload.articles ?? []).map((article) => ({
    ...article,
    url: `${storeRoot(slug)}/blog/${article.handle}`,
  }))
  const article = articles.find((item) => item.handle === request.articleHandle) ?? null
  const menus = Object.fromEntries(
    Object.entries(payload.menus ?? {}).map(([handle, items]) => [
      handle,
      (items ?? []).map((item) => ({ ...item, url: publicHref(slug, item.href) })),
    ]),
  )
  const cartLines = request.cart
    .map((line) => {
      const item = products.find((productItem) => productItem.id === line.product_id)
      if (!item) return null
      return {
        ...line,
        product: item,
        line_price: item.price * line.quantity,
      }
    })
    .filter(Boolean)
  const cartTotal = cartLines.reduce((sum, line) => sum + (line?.line_price ?? 0), 0)
  const headerLinks = (menus.header ?? []).map((item) => ({ ...item, title: item.label }))
  const footerLinks = (menus.footer ?? []).map((item) => ({ ...item, title: item.label }))
  const collection = { title: "Catalog", handle: "catalog", products, url: `${storeRoot(slug)}/catalog` }
  const context = {
    store: payload.store,
    shop: {
      name: payload.store.title,
      currency: payload.store.currency,
      domain: payload.store.slug,
    },
    catalog: { products },
    collections: { all: collection },
    collection,
    products,
    product,
    pages,
    page,
    blog: payload.blog,
    articles,
    article,
    menus,
    linklists: {
      header: { links: headerLinks },
      footer: { links: footerLinks },
      "main-menu": { links: headerLinks },
    },
    cart: {
      lines: cartLines,
      items: cartLines,
      item_count: request.cart.reduce((sum, line) => sum + line.quantity, 0),
      total: cartTotal,
      total_price: cartTotal,
    },
    settings: (settingsData.current ?? settingsData) as Record<string, unknown>,
    routes: {
      root: storeRoot(slug),
      root_url: storeRoot(slug),
      catalog: `${storeRoot(slug)}/catalog`,
      collections_url: `${storeRoot(slug)}/catalog`,
      cart: `${storeRoot(slug)}/cart`,
      cart_url: `${storeRoot(slug)}/cart`,
      cart_add: `${storeRoot(slug)}/cart/add`,
      cart_add_url: `${storeRoot(slug)}/cart/add`,
      checkout: `${storeRoot(slug)}/checkout`,
      blog: `${storeRoot(slug)}/blog`,
    },
    request: { path: request.path, preview: Boolean(payload.preview), page_type: request.template },
    template: request.template,
    content_for_header: "",
    content_for_layout: "",
  }

  const template = readTemplate(files, request.template)
  const liquidTemplate = readLiquidTemplate(files, request.template)
  const body =
    template.order.length > 0
      ? await renderJsonTemplate(files, template, context, settingsData)
      : liquidTemplate
        ? await renderConstella(files, liquidTemplate, context, settingsData)
        : ""
  const layout = themeLayoutSource(files)
  const html = await renderConstella(files, layout, { ...context, content_for_layout: body }, settingsData)
  const css = themeCss(files)
  return { html, css, title: page?.seo_title || product?.title || article?.title || payload.store.seo_title || payload.store.title }
}
