import { normalizeThemeFiles } from "@/lib/constella/files"
import { themeLayout, themeSections, themeTemplates } from "@/lib/constella/themes/sections"
import type { ThemeFiles, ThemePackage } from "@/lib/constella/types"

function settingsData(values: Record<string, string>) {
  return {
    current: {
      ...values,
      sections: {
        announcement: { type: "announcement", settings: { text: values.announcement } },
        header: { type: "header", settings: {} },
        footer: { type: "footer", settings: {} },
      },
    },
  }
}

function pack(theme: ThemePackage): ThemePackage {
  return { ...theme, files: normalizeThemeFiles(theme.files as unknown as Record<string, unknown>) }
}

const sharedFiles = {
  "layout/theme.constella": themeLayout,
  ...themeSections(),
  ...themeTemplates(),
}

export const harborTheme = pack({
  slug: "harbor",
  name: "Harbor",
  description: "A warm retail storefront with generous type and a quiet catalog.",
  preview: { background: "#f4efe6", foreground: "#1f1a14", accent: "#9a4d2e" },
  files: {
    ...sharedFiles,
    "config/settings_schema.json": [
      { name: "Colors", settings: [{ type: "color", id: "color_background", label: "Background", default: "#f4efe6" }] },
    ],
    "config/settings_data.json": settingsData({
      announcement: "Harbor is open for pickup orders.",
      color_background: "#f4efe6",
      color_foreground: "#1f1a14",
      color_accent: "#9a4d2e",
    }),
    "assets/theme.css": `:root { --bg: #f4efe6; --fg: #1f1a14; --accent: #9a4d2e; --card: #fffaf3; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font-family: Georgia, "Times New Roman", serif; }
a { color: inherit; }
.announce { background: var(--accent); color: white; text-align: center; padding: 10px 16px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 13px; }
.site-header, .site-footer, main { width: min(1080px, calc(100% - 32px)); margin: 0 auto; }
.site-header, .site-footer { display: flex; justify-content: space-between; gap: 16px; align-items: center; padding: 22px 0; }
.site-header nav, .site-footer nav { display: flex; gap: 16px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 14px; }
.brand { font-size: 22px; text-decoration: none; }
.hero { padding: 72px 0 40px; max-width: 640px; }
.hero h1 { font-size: clamp(40px, 7vw, 72px); line-height: 0.95; margin: 8px 0 16px; }
.eyebrow { letter-spacing: 0.16em; text-transform: uppercase; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 12px; }
.button, button.button { display: inline-flex; background: var(--accent); color: white; text-decoration: none; border: 0; padding: 12px 18px; font: inherit; cursor: pointer; }
.section-head { display: flex; justify-content: space-between; align-items: baseline; }
.product-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 18px; }
.product-card { display: flex; flex-direction: column; gap: 8px; text-decoration: none; background: var(--card); padding: 12px; }
.product-card img, .product-media img, .product-fallback { width: 100%; aspect-ratio: 1; object-fit: cover; background: #e7dfd2; display: grid; place-items: center; font-size: 40px; }
.product-main { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; padding: 32px 0; }
.price { font-size: 24px; }
.rich-text, .page-main, .blog-list, .article-main, .cart-main, .catalog { padding: 24px 0 48px; }
.cart-lines { list-style: none; padding: 0; }
.cart-lines li { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #e0d6c8; }
@media (max-width: 720px) { .product-main, .site-header, .site-footer { grid-template-columns: 1fr; display: grid; } }`,
  } as unknown as ThemeFiles,
})

export const marketTheme = pack({
  slug: "market",
  name: "Market",
  description: "A dense catalog theme for shops that want products first.",
  preview: { background: "#111111", foreground: "#f5f5f5", accent: "#d6ff4b" },
  files: {
    ...sharedFiles,
    "config/settings_schema.json": [
      { name: "Colors", settings: [{ type: "color", id: "color_background", label: "Background", default: "#111111" }] },
    ],
    "config/settings_data.json": settingsData({
      announcement: "Market catalog is live.",
      color_background: "#111111",
      color_foreground: "#f5f5f5",
      color_accent: "#d6ff4b",
    }),
    "assets/theme.css": `:root { --bg: #111; --fg: #f5f5f5; --accent: #d6ff4b; --card: #1b1b1b; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font-family: ui-sans-serif, system-ui, sans-serif; }
a { color: inherit; }
.announce { background: var(--accent); color: #111; text-align: center; padding: 8px 16px; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.site-header, .site-footer, main { width: min(1180px, calc(100% - 24px)); margin: 0 auto; }
.site-header, .site-footer { display: flex; justify-content: space-between; gap: 12px; align-items: center; padding: 16px 0; border-bottom: 1px solid #2a2a2a; }
.site-header nav, .site-footer nav { display: flex; gap: 12px; font-size: 13px; }
.brand { font-weight: 800; text-decoration: none; text-transform: uppercase; }
.hero { padding: 36px 0 20px; }
.hero h1 { font-size: clamp(32px, 6vw, 56px); margin: 6px 0 10px; }
.eyebrow { color: var(--accent); font-size: 12px; text-transform: uppercase; }
.button, button.button { display: inline-flex; background: var(--accent); color: #111; text-decoration: none; border: 0; padding: 10px 14px; font: inherit; font-weight: 700; cursor: pointer; }
.section-head { display: flex; justify-content: space-between; align-items: baseline; }
.product-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.product-card { display: flex; flex-direction: column; gap: 6px; text-decoration: none; background: var(--card); padding: 8px; }
.product-card img, .product-media img, .product-fallback { width: 100%; aspect-ratio: 1; object-fit: cover; background: #222; display: grid; place-items: center; }
.product-main { display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 24px; padding: 24px 0; }
.price { font-size: 22px; color: var(--accent); }
.rich-text, .page-main, .blog-list, .article-main, .cart-main, .catalog { padding: 20px 0 40px; }
.cart-lines { list-style: none; padding: 0; }
.cart-lines li { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #2a2a2a; }
@media (max-width: 720px) { .product-main, .site-header, .site-footer { display: grid; } }`,
  } as unknown as ThemeFiles,
})

export const atelierTheme = pack({
  slug: "atelier",
  name: "Atelier",
  description: "An editorial storefront with quiet type and generous space.",
  preview: { background: "#f7f4ef", foreground: "#1c1917", accent: "#44403c" },
  files: {
    ...sharedFiles,
    "config/settings_schema.json": [
      { name: "Colors", settings: [{ type: "color", id: "color_background", label: "Background", default: "#f7f4ef" }] },
    ],
    "config/settings_data.json": settingsData({
      announcement: "Atelier is open for pickup.",
      color_background: "#f7f4ef",
      color_foreground: "#1c1917",
      color_accent: "#44403c",
    }),
    "assets/theme.css": `:root { --bg: #f7f4ef; --fg: #1c1917; --accent: #44403c; --card: #fff; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font-family: "Iowan Old Style", Palatino, serif; }
a { color: inherit; }
.announce { background: transparent; color: var(--fg); text-align: center; padding: 14px 16px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; border-bottom: 1px solid #e7e5e4; }
.site-header, .site-footer, main { width: min(980px, calc(100% - 40px)); margin: 0 auto; }
.site-header, .site-footer { display: flex; justify-content: space-between; gap: 16px; align-items: center; padding: 28px 0; }
.site-header nav, .site-footer nav { display: flex; gap: 18px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 13px; }
.brand { font-size: 20px; text-decoration: none; letter-spacing: 0.08em; text-transform: uppercase; }
.hero { padding: 88px 0 48px; max-width: 560px; }
.hero h1 { font-size: clamp(42px, 7vw, 68px); line-height: 0.95; margin: 8px 0 16px; font-weight: 500; }
.eyebrow { letter-spacing: 0.18em; text-transform: uppercase; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 11px; }
.button, button.button { display: inline-flex; background: var(--accent); color: white; text-decoration: none; border: 0; padding: 12px 18px; font: inherit; cursor: pointer; }
.section-head { display: flex; justify-content: space-between; align-items: baseline; }
.product-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 28px; }
.product-card { display: flex; flex-direction: column; gap: 10px; text-decoration: none; }
.product-card img, .product-media img, .product-fallback { width: 100%; aspect-ratio: 3/4; object-fit: cover; background: #ece7e1; display: grid; place-items: center; font-size: 40px; }
.product-main { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; padding: 40px 0; }
.price { font-size: 22px; }
.rich-text, .page-main, .blog-list, .article-main, .cart-main, .catalog { padding: 24px 0 56px; }
.cart-lines { list-style: none; padding: 0; }
.cart-lines li { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #e7e5e4; }
@media (max-width: 720px) { .product-main, .site-header, .site-footer { grid-template-columns: 1fr; display: grid; } }`,
  } as unknown as ThemeFiles,
})

export const counterTheme = pack({
  slug: "counter",
  name: "Counter",
  description: "A compact pickup storefront for busy neighborhood shops.",
  preview: { background: "#fff7ed", foreground: "#1c1917", accent: "#c2410c" },
  files: {
    ...sharedFiles,
    "config/settings_schema.json": [
      { name: "Colors", settings: [{ type: "color", id: "color_background", label: "Background", default: "#fff7ed" }] },
    ],
    "config/settings_data.json": settingsData({
      announcement: "Order ahead and collect at the counter.",
      color_background: "#fff7ed",
      color_foreground: "#1c1917",
      color_accent: "#c2410c",
    }),
    "assets/theme.css": `:root { --bg: #fff7ed; --fg: #1c1917; --accent: #c2410c; --card: #fff; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font-family: ui-sans-serif, system-ui, sans-serif; }
a { color: inherit; }
.announce { background: var(--accent); color: white; text-align: center; padding: 8px 16px; font-size: 13px; font-weight: 600; }
.site-header, .site-footer, main { width: min(1120px, calc(100% - 24px)); margin: 0 auto; }
.site-header, .site-footer { display: flex; justify-content: space-between; gap: 12px; align-items: center; padding: 16px 0; }
.site-header nav, .site-footer nav { display: flex; gap: 14px; font-size: 14px; }
.brand { font-size: 18px; font-weight: 700; text-decoration: none; }
.hero { padding: 40px 0 24px; }
.hero h1 { font-size: clamp(32px, 6vw, 52px); margin: 6px 0 10px; }
.eyebrow { color: var(--accent); font-size: 12px; text-transform: uppercase; font-weight: 700; }
.button, button.button { display: inline-flex; background: var(--accent); color: white; text-decoration: none; border: 0; padding: 10px 14px; font: inherit; font-weight: 600; cursor: pointer; border-radius: 999px; }
.section-head { display: flex; justify-content: space-between; align-items: baseline; }
.product-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
.product-card { display: flex; flex-direction: column; gap: 6px; text-decoration: none; background: var(--card); padding: 10px; border-radius: 16px; }
.product-card img, .product-media img, .product-fallback { width: 100%; aspect-ratio: 1; object-fit: cover; background: #ffedd5; display: grid; place-items: center; border-radius: 12px; }
.product-main { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; padding: 24px 0; }
.price { font-size: 22px; }
.rich-text, .page-main, .blog-list, .article-main, .cart-main, .catalog { padding: 20px 0 40px; }
.cart-lines { list-style: none; padding: 0; }
.cart-lines li { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #fed7aa; }
@media (max-width: 720px) { .product-main, .site-header, .site-footer { display: grid; } }`,
  } as unknown as ThemeFiles,
})

export const starterThemes = [harborTheme, marketTheme, atelierTheme, counterTheme]

export function themeBySlug(slug: string) {
  return starterThemes.find((theme) => theme.slug === slug) ?? harborTheme
}
