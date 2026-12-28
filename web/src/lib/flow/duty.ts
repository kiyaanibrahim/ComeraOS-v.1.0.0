import { roundMoney, roundUnit } from "@/lib/flow/cost"

export const DEFAULT_REVENUE_FEE_RATE = 1

export type PreferentialRate = {
  id: string
  tariff_id: string
  agreement: string
  country_of_origin: string
  duty_rate: number
}

export type DutyTariff = {
  id: string
  hs_code: string
  description: string
  duty_rate: number
  preferential: PreferentialRate[]
}

export type DutyHeader = {
  exchangeRate: number
  invoiceValue: number
  freight: number
  insurance: number
  revenueFeeRate: number
}

export type DutyLineInput = {
  quantity: number
  unitCost: number
  dutyRate: number
  customsOverride: number | null
}

export function dutyNumber(value: string | number | null | undefined) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function normalizeHs(code: string) {
  return code.replace(/[\s.]/g, "").toLowerCase()
}

export function findTariff(tariffs: DutyTariff[], hsCode: string) {
  const key = normalizeHs(hsCode)
  if (!key) return undefined
  return tariffs.find((tariff) => normalizeHs(tariff.hs_code) === key)
}

export function tariffRate(tariff: DutyTariff, country: string) {
  const origin = country.trim().toLowerCase()
  const matches = origin
    ? tariff.preferential.filter((rate) => rate.country_of_origin.trim().toLowerCase() === origin)
    : []
  const best = matches.sort((a, b) => a.duty_rate - b.duty_rate)[0]
  if (best) return { rate: best.duty_rate, agreement: best.agreement }
  return { rate: tariff.duty_rate, agreement: null }
}

export function calculateDuty(header: DutyHeader, lines: DutyLineInput[]) {
  const rate = header.exchangeRate
  const invoices = lines.map((line) => roundMoney(line.quantity * roundUnit(line.unitCost)))
  const lineSum = invoices.reduce((sum, value) => sum + value, 0)

  const rows = lines.map((line, index) => {
    const invoice = invoices[index]
    const share = lineSum > 0 ? invoice / lineSum : 0
    const freight = roundMoney(header.freight * share * rate)
    const insurance = roundMoney(header.insurance * share * rate)
    const cif = roundMoney(roundMoney(header.invoiceValue * share * rate) + freight + insurance)
    const customs = line.customsOverride ?? cif
    const duty = roundMoney((customs * line.dutyRate) / 100)
    const fee = roundMoney((customs * header.revenueFeeRate) / 100)
    const charges = roundMoney(duty + fee)
    return {
      invoice,
      freight,
      insurance,
      cif,
      customs,
      duty,
      fee,
      charges,
      landedUnit: line.quantity > 0 ? roundUnit((cif + charges) / line.quantity) : 0,
    }
  })

  const invoice = roundMoney(header.invoiceValue * rate)
  const freight = roundMoney(header.freight * rate)
  const insurance = roundMoney(header.insurance * rate)
  const cif = roundMoney(invoice + freight + insurance)
  const customs = roundMoney(rows.reduce((sum, row) => sum + row.customs, 0))
  const duty = roundMoney(rows.reduce((sum, row) => sum + row.duty, 0))
  const fee = roundMoney(rows.reduce((sum, row) => sum + row.fee, 0))
  const charges = roundMoney(duty + fee)

  return {
    rows,
    lineSum: roundMoney(lineSum),
    totals: { invoice, freight, insurance, cif, customs, duty, fee, charges, landed: roundMoney(cif + charges) },
  }
}
