export type PhoneCountry = {
  iso: string
  name: string
  dial: string
}

export const defaultPhoneCountry = "MV"

export const phoneCountries: PhoneCountry[] = [
  { iso: "MV", name: "Maldives", dial: "960" },
  { iso: "AF", name: "Afghanistan", dial: "93" },
  { iso: "AL", name: "Albania", dial: "355" },
  { iso: "DZ", name: "Algeria", dial: "213" },
  { iso: "AR", name: "Argentina", dial: "54" },
  { iso: "AU", name: "Australia", dial: "61" },
  { iso: "AT", name: "Austria", dial: "43" },
  { iso: "BH", name: "Bahrain", dial: "973" },
  { iso: "BD", name: "Bangladesh", dial: "880" },
  { iso: "BE", name: "Belgium", dial: "32" },
  { iso: "BR", name: "Brazil", dial: "55" },
  { iso: "BN", name: "Brunei", dial: "673" },
  { iso: "KH", name: "Cambodia", dial: "855" },
  { iso: "CA", name: "Canada", dial: "1" },
  { iso: "CN", name: "China", dial: "86" },
  { iso: "DK", name: "Denmark", dial: "45" },
  { iso: "EG", name: "Egypt", dial: "20" },
  { iso: "FI", name: "Finland", dial: "358" },
  { iso: "FR", name: "France", dial: "33" },
  { iso: "DE", name: "Germany", dial: "49" },
  { iso: "HK", name: "Hong Kong", dial: "852" },
  { iso: "IN", name: "India", dial: "91" },
  { iso: "ID", name: "Indonesia", dial: "62" },
  { iso: "IE", name: "Ireland", dial: "353" },
  { iso: "IT", name: "Italy", dial: "39" },
  { iso: "JP", name: "Japan", dial: "81" },
  { iso: "JO", name: "Jordan", dial: "962" },
  { iso: "KW", name: "Kuwait", dial: "965" },
  { iso: "MY", name: "Malaysia", dial: "60" },
  { iso: "NP", name: "Nepal", dial: "977" },
  { iso: "NL", name: "Netherlands", dial: "31" },
  { iso: "NZ", name: "New Zealand", dial: "64" },
  { iso: "NG", name: "Nigeria", dial: "234" },
  { iso: "NO", name: "Norway", dial: "47" },
  { iso: "OM", name: "Oman", dial: "968" },
  { iso: "PK", name: "Pakistan", dial: "92" },
  { iso: "PH", name: "Philippines", dial: "63" },
  { iso: "QA", name: "Qatar", dial: "974" },
  { iso: "SA", name: "Saudi Arabia", dial: "966" },
  { iso: "SG", name: "Singapore", dial: "65" },
  { iso: "ZA", name: "South Africa", dial: "27" },
  { iso: "KR", name: "South Korea", dial: "82" },
  { iso: "ES", name: "Spain", dial: "34" },
  { iso: "LK", name: "Sri Lanka", dial: "94" },
  { iso: "SE", name: "Sweden", dial: "46" },
  { iso: "CH", name: "Switzerland", dial: "41" },
  { iso: "TH", name: "Thailand", dial: "66" },
  { iso: "TR", name: "Turkey", dial: "90" },
  { iso: "AE", name: "United Arab Emirates", dial: "971" },
  { iso: "GB", name: "United Kingdom", dial: "44" },
  { iso: "US", name: "United States", dial: "1" },
  { iso: "VN", name: "Vietnam", dial: "84" },
]

const countriesByDial = [...phoneCountries].sort((a, b) => b.dial.length - a.dial.length)

export function countryByIso(iso: string) {
  return phoneCountries.find((country) => country.iso === iso) ?? phoneCountries[0]
}

export function digitsOnly(value: string) {
  return value.replace(/\D/g, "")
}

export function parsePhone(value: string | null | undefined): { iso: string; national: string } {
  const raw = value?.trim() ?? ""
  const digits = digitsOnly(raw)
  if (!digits) return { iso: defaultPhoneCountry, national: "" }

  if (raw.startsWith("+") || digits.startsWith("960")) {
    const matched = countriesByDial.find((country) => digits.startsWith(country.dial))
    if (matched) {
      return { iso: matched.iso, national: digits.slice(matched.dial.length) }
    }
  }

  return { iso: defaultPhoneCountry, national: digits }
}

export function formatPhone(iso: string, national: string) {
  const country = countryByIso(iso)
  const local = digitsOnly(national)
  return local ? `+${country.dial}${local}` : ""
}

export function formatPhoneDisplay(value: string | null | undefined) {
  const parsed = parsePhone(value)
  if (!parsed.national) return ""
  const country = countryByIso(parsed.iso)
  return `+${country.dial} ${parsed.national}`
}

export function isValidPhone(iso: string, national: string) {
  const local = digitsOnly(national)
  if (iso === "MV") return local.length === 7
  return local.length >= 4 && local.length <= 14
}
