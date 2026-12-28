export function parseImeis(raw: string) {
  return raw
    .split(/[\s,;]+/)
    .map((value) => value.replace(/\D/g, ""))
    .filter(Boolean)
}
