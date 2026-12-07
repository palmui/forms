// Decimal arithmetic uses scaled integers so repeated fractional steps stay exact.
function decimal(value: number) {
  const [mantissa = '0', exponent = '0'] = value.toString().split('e')
  return {
    coefficient: BigInt(mantissa.replace('.', '')),
    scale: (mantissa.split('.')[1]?.length ?? 0) - Number(exponent),
  }
}

function scaledInteger(part: ReturnType<typeof decimal>, scale: number) {
  return part.coefficient * 10n ** BigInt(scale - part.scale)
}

export function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function parseNumber(text: string): number | null | undefined {
  const value = text.trim()
  if (!value) return null
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(value)) return undefined
  const number = Number(value.replace(',', '.'))
  return Number.isFinite(number) ? number : undefined
}

export function clampNumber(value: number, min?: number, max?: number) {
  return Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value))
}

export function snapNumberToStep(value: number, min: number, max: number, step: number) {
  if (![value, min, max, step].every(Number.isFinite) || step <= 0 || min > max) throw new RangeError('Invalid numeric step bounds')
  const target = decimal(clampNumber(value, min, max))
  const lower = decimal(min)
  const upper = decimal(max)
  const increment = decimal(step)
  const scale = Math.max(target.scale, lower.scale, upper.scale, increment.scale)
  const start = scaledInteger(lower, scale)
  const size = scaledInteger(increment, scale)
  const offset = scaledInteger(target, scale) - start
  // Bias exact half steps upward, then cap the result at the last reachable step.
  const nearest = (2n * offset + size) / (2n * size)
  const last = (scaledInteger(upper, scale) - start) / size
  const snapped = start + size * (nearest > last ? last : nearest)
  return Number(`${snapped}e${-scale}`)
}

export function stepNumber(value: number, step: number, direction: -1 | 1, min?: number, max?: number, loop = false, multiplier = 1) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0 || (direction !== -1 && direction !== 1) || !Number.isSafeInteger(multiplier) || multiplier < 1 || (min !== undefined && !Number.isFinite(min)) || (max !== undefined && !Number.isFinite(max)) || (min !== undefined && max !== undefined && min > max)) throw new RangeError('Invalid numeric step')
  const current = decimal(value)
  const increment = decimal(step)
  const lower = min === undefined ? undefined : decimal(min)
  const upper = max === undefined ? undefined : decimal(max)
  const scale = Math.max(0, current.scale, increment.scale, lower?.scale ?? 0, upper?.scale ?? 0)
  const integer = (part: ReturnType<typeof decimal>) => scaledInteger(part, scale)
  let next = integer(current) + BigInt(direction) * integer(increment) * BigInt(multiplier)
  if (loop && lower && upper && min !== undefined && max !== undefined && min !== max) {
    if (next > integer(upper)) return min
    if (next < integer(lower)) return max
  }
  if (lower && next < integer(lower)) next = integer(lower)
  if (upper && next > integer(upper)) next = integer(upper)
  const result = Number(`${next}e-${scale}`)
  return Number.isFinite(result) ? result : value
}
