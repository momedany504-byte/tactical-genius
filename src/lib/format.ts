const numberFormatter = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })

/** Formats pitch measurements without trailing zeroes (105 → "105", 54.86 → "54.86"). */
export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

export function formatMetres(value: number): string {
  return `${formatNumber(value)} m`
}

/** Formats length × width in metres, e.g. "105 × 68 m". */
export function formatDimensions(length: number, width: number): string {
  return `${formatNumber(length)} × ${formatNumber(width)} m`
}

/** Formats a numeric range, e.g. "80–120". */
export function formatRange(min: number, max: number): string {
  return `${formatNumber(min)}–${formatNumber(max)}`
}
