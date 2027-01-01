export type ThemeFiles = Record<string, string>

export type ThemePackage = {
  slug: string
  name: string
  description: string
  preview: {
    background: string
    foreground: string
    accent: string
  }
  files: ThemeFiles
}

export type SectionSchema = {
  name: string
  settings: SchemaField[]
  blocks?: SchemaBlock[]
  max_blocks?: number
}

export type SchemaBlock = {
  type: string
  name: string
  settings: SchemaField[]
}

export type SchemaField = {
  type: string
  id: string
  label: string
  default?: string | number | boolean
  min?: number
  max?: number
  options?: { value: string; label: string }[]
}

export type TemplateSection = {
  type: string
  settings?: Record<string, unknown>
  blocks?: Record<string, { type: string; settings?: Record<string, unknown> }>
  block_order?: string[]
  disabled?: boolean
}

export type JsonTemplate = {
  sections: Record<string, TemplateSection>
  order: string[]
}

export type StorefrontProduct = {
  id: string
  title: string
  handle: string
  sku: string
  description: string
  price: number
  available: boolean
  images: string[]
  image?: string
  url: string
}

export type StorefrontPage = {
  id: string
  title: string
  handle: string
  body: string
  seo_title: string
  seo_description: string
  url: string
}

export type StorefrontArticle = {
  id: string
  title: string
  handle: string
  excerpt: string
  body: string
  published_at: string | null
  url: string
}

export type StorefrontMenuItem = {
  label: string
  href: string
  url: string
}

export type CartLine = {
  product_id: string
  quantity: number
}

export type StorefrontPayload = {
  locked: boolean
  preview?: boolean
  store: {
    id: string
    business_id: string
    slug: string
    title: string
    seo_title: string
    seo_description: string
    currency: string
    locale: string
    status: string
  }
  theme: {
    id: string | null
    name: string
    files: Record<string, unknown>
    settings: Record<string, unknown>
  } | null
  products: StorefrontProduct[]
  pages: StorefrontPage[]
  blog: { title: string; handle: string } | null
  articles: StorefrontArticle[]
  menus: Record<string, StorefrontMenuItem[]>
}
