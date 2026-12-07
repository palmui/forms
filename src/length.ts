/** Match HTML maxlength: non-negative UTF-16 code units, with invalid limits omitted. */
export function textLimit(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined
}

/** Never leave half of a surrogate pair at the boundary. */
export function limitText(value: string, limit: number | undefined, previous?: string): string {
  limit = textLimit(limit)
  // Match native maxlength recovery: an externally supplied long value may shrink,
  // without discarding unrelated characters on the first Backspace.
  if (limit !== undefined && previous !== undefined && previous.length > limit) return value.length < previous.length ? value : previous
  if (limit === undefined || value.length <= limit) return value
  let end = limit
  if (end > 0 && /[\uD800-\uDBFF]/.test(value.charAt(end - 1))) end--
  return value.slice(0, end)
}
