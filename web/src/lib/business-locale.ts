export const defaultBusinessTimezone = "Indian/Maldives"
export const defaultBusinessCurrency = "MVR"

const storagePrefix = "comera-company-locale:"

export type BusinessLocale = {
  timezone: string
  currency: string
}

export function defaultBusinessLocale(): BusinessLocale {
  return {
    timezone: defaultBusinessTimezone,
    currency: defaultBusinessCurrency,
  }
}

export function rememberCompanyLocale(companyId: string, locale: BusinessLocale) {
  if (typeof window === "undefined") return
  window.sessionStorage.setItem(`${storagePrefix}${companyId}`, JSON.stringify(locale))
}

export function readCompanyLocale(companyId: string): BusinessLocale {
  const fallback = defaultBusinessLocale()
  if (typeof window === "undefined") return fallback
  try {
    const raw = window.sessionStorage.getItem(`${storagePrefix}${companyId}`)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<BusinessLocale>
    return {
      timezone: typeof parsed.timezone === "string" && parsed.timezone ? parsed.timezone : fallback.timezone,
      currency: typeof parsed.currency === "string" && parsed.currency ? parsed.currency : fallback.currency,
    }
  } catch {
    return fallback
  }
}
