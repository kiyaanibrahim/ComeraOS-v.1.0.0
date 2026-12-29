export function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 100) / 100
}

/** A maximum of 0 means the business has not set a cap. */
export function effectiveCreditLimit(customerLimit: number, maxLimit: number) {
  const limit = Math.max(0, roundMoney(customerLimit))
  const cap = roundMoney(maxLimit)
  if (cap > 0) return Math.min(limit, cap)
  return limit
}

export function availableCredit(outstanding: number, customerLimit: number, maxLimit: number) {
  return roundMoney(Math.max(0, effectiveCreditLimit(customerLimit, maxLimit) - roundMoney(outstanding)))
}
