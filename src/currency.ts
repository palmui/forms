import type { CurrencyFormatOptions } from './types.js'

const bidi = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
const clean = (value: string) => value.normalize('NFKC').replace(bidi, '').trim()
export interface CurrencyFormat {
  currency: string; locale: string; symbol: string; precision: number; position: 'start' | 'end'
  decimal: string; group: string; primary: number; secondary: number; digits: readonly string[]; tokens: readonly string[]
  display: Intl.NumberFormat; editing: Intl.NumberFormat; canonical: Intl.NumberFormat
}
export interface CurrencyDraft { text: string; value: number | null | undefined }

export function createCurrencyFormat(options: CurrencyFormatOptions = {}): CurrencyFormat {
  let locale = options.locale || 'ru-RU'
  try { new Intl.NumberFormat(locale) } catch { locale = 'ru-RU' }
  const currency = /^[a-z]{3}$/i.test(options.currency || '') ? options.currency!.toUpperCase() : 'RUB'
  const currencyDisplay = ['symbol', 'narrowSymbol', 'code'].includes(options.currencyDisplay || '') ? options.currencyDisplay! : 'narrowSymbol'
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay })
  const precision = Number.isInteger(options.precision) && options.precision! >= 0 && options.precision! <= 8 ? options.precision! : money.resolvedOptions().maximumFractionDigits!
  const parts = money.formatToParts(1)
  const probe = new Intl.NumberFormat(locale, { useGrouping: true, minimumFractionDigits: 1, maximumFractionDigits: 1 }).formatToParts(1234567890123.4)
  const chunks = probe.filter(part => part.type === 'integer').map(part => [...part.value].length)
  const digitFormatter = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 0 })
  const tokens = new Set([currency, ...(['symbol', 'narrowSymbol', 'code'] as const).map(display => clean(new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: display }).formatToParts(1).find(part => part.type === 'currency')?.value || currency))])
  return {
    currency, locale, precision, symbol: parts.find(part => part.type === 'currency')?.value || currency,
    position: parts.findIndex(part => part.type === 'currency') < parts.findIndex(part => part.type === 'integer') ? 'start' : 'end',
    decimal: clean(probe.find(part => part.type === 'decimal')?.value || '.'), group: clean(probe.find(part => part.type === 'group')?.value || ' ') || ' ',
    primary: chunks.at(-1) || 3, secondary: chunks.at(-2) || chunks.at(-1) || 3,
    digits: Array.from({ length: 10 }, (_, digit) => digitFormatter.format(digit).replace(bidi, '')),
    tokens: [...tokens].sort((a, b) => b.length - a.length),
    display: new Intl.NumberFormat(locale, { useGrouping: options.useGrouping !== false, minimumFractionDigits: precision, maximumFractionDigits: precision }),
    editing: new Intl.NumberFormat(locale, { useGrouping: false, minimumFractionDigits: 0, maximumFractionDigits: precision }),
    canonical: new Intl.NumberFormat('en-US', { useGrouping: false, minimumFractionDigits: 0, maximumFractionDigits: precision }),
  }
}

function integerDigits(text: string, format: CurrencyFormat, decimal?: string): string | undefined {
  if (text.includes('#')) return undefined
  let value = text.replace(/\s/g, '#')
  if (format.group !== decimal) value = value.replaceAll(format.group, '#')
  if (!value.includes('#')) return /^\d*$/.test(value) ? value : undefined
  const pattern = new RegExp(`^\\d{1,${format.secondary}}(?:#\\d{${format.secondary}})*#\\d{${format.primary}}$`)
  return pattern.test(value) ? value.replaceAll('#', '') : undefined
}
export function parseCurrency(source: string, format: CurrencyFormat, allowNegative = true): CurrencyDraft | undefined {
  if (source.length > 128) return undefined
  let value = clean(source).replace(/\u2212/g, '-')
  if (!value) return { text: '', value: null }
  for (let digit = 0; digit < 10; digit++) value = value.replaceAll(clean(format.digits[digit]!), String(digit))
  let sign = ''
  if (value.startsWith('(') && value.endsWith(')')) { sign = '-'; value = value.slice(1, -1).trim() }
  if (/^[+-]/.test(value)) { if (sign) return undefined; sign = value[0]!; value = value.slice(1).trim() }
  for (const token of format.tokens) {
    if (value.toUpperCase().startsWith(token.toUpperCase())) { value = value.slice(token.length).trim(); break }
    if (value.toUpperCase().endsWith(token.toUpperCase())) { value = value.slice(0, -token.length).trim(); break }
  }
  if (/^[+-]/.test(value)) { if (sign) return undefined; sign = value[0]!; value = value.slice(1).trim() }
  if (sign === '-' && !allowNegative) return undefined
  if (!value) return sign ? { text: sign, value: undefined } : undefined
  let decimal: string | undefined
  if (value.includes(format.decimal)) decimal = format.decimal
  else for (const alternative of ['.', ',']) if (value.includes(alternative) && integerDigits(value, format) === undefined) { decimal = alternative; break }
  const parts = decimal ? value.split(decimal) : [value]
  if (parts.length > 2 || (decimal && format.precision === 0)) return undefined
  const integer = integerDigits(parts[0]!, format, decimal)
  const fraction = parts[1] ?? ''
  if (integer === undefined || !/^\d*$/.test(fraction) || fraction.length > format.precision) return undefined
  const significantInteger = integer.replace(/^0+/, '') || '0'
  if (significantInteger.length + format.precision > 15) return undefined
  const text = `${sign === '-' ? '-' : ''}${integer || '0'}${decimal ? `.${fraction}` : ''}`
  const number = Number(text)
  if (!Number.isFinite(number)) return undefined
  return { text: text.replace(/[0-9]/g, digit => format.digits[Number(digit)]!).replace('.', format.decimal), value: number === 0 ? 0 : number }
}
export function finiteAmount(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) ? value : null }
export function normalizeCurrencyNumber(value: number | null | undefined, format: CurrencyFormat): number | null {
  const number = finiteAmount(value)
  if (number === null) return null
  return parseCurrency(format.editing.format(number), format)?.value ?? number
}
export function formatCurrencyNumber(value: unknown, format: CurrencyFormat, editing = false): string {
  const number = finiteAmount(value)
  return number === null ? '' : (editing ? format.editing : format.display).format(number).replace(bidi, '')
}

/** Match the caret by meaningful number characters when grouping/affixes disappear. */
export function currencyCaret(source: string, target: string, offset: number, format: CurrencyFormat): number {
  if (offset >= source.length) return target.length
  const meaningful = (char: string) => /[0-9+-]/.test(char) || char === format.decimal || format.digits.includes(char)
  const count = [...source.slice(0, offset)].filter(meaningful).length
  if (!count) return 0
  let seen = 0, index = 0
  for (const char of target) {
    index += char.length
    if (meaningful(char) && ++seen === count) return index
  }
  return target.length
}
