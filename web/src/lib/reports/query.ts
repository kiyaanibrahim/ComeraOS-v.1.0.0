export async function fetchAll<T>(
  run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const size = 1000
  const rows: T[] = []
  for (let start = 0; ; start += size) {
    const { data, error } = await run(start, start + size - 1)
    if (error) throw new Error(error.message)
    const chunk = data ?? []
    rows.push(...chunk)
    if (chunk.length < size) break
  }
  return rows
}

export function asNumber(value: unknown) {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : 0
}

export function labelize(value: string) {
  return value.replaceAll("_", " ").replaceAll("-", " ")
}
