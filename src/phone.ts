import { AsYouType, getCountries, getCountryCallingCode, getExampleNumber, parseIncompletePhoneNumber, validatePhoneNumberLength, type CountryCode } from 'libphonenumber-js/min'
import examples from 'libphonenumber-js/mobile/examples'
import type { PhoneCountryOption, PhoneInputState } from './types.js'

const supported = new Set(getCountries())
export function phoneCountry(country: CountryCode): CountryCode { return supported.has(country) ? country : 'ES' }

export function phoneCountries(locale: string, countries?: readonly CountryCode[], names?: Partial<Record<CountryCode, string>>): PhoneCountryOption[] {
  let resolved = locale
  try { new Intl.DisplayNames([resolved], { type: 'region' }) } catch { resolved = 'en' }
  const labels = new Intl.DisplayNames([resolved], { type: 'region' })
  const source = countries?.length ? [...new Set(countries)].filter(code => supported.has(code)) : getCountries()
  return source.map(code => ({ code, name: names?.[code] ?? labels.of(code) ?? code, callingCode: `+${getCountryCallingCode(code)}` }))
    .sort((a, b) => a.name.localeCompare(b.name, resolved))
}

/** Country metadata chooses formatting dynamically; masks are not fixed-length patterns. */
export function readPhone(raw: string, selected: CountryCode, international: boolean): PhoneInputState {
  const fallback = phoneCountry(selected)
  const source = parseIncompletePhoneNumber(raw)
  const parser = new AsYouType(fallback)
  const draft = parser.input(source)
  const parsedCountry = parser.getCountry()
  const country = source.startsWith('+') ? parsedCountry ?? fallback : fallback
  const callingCode = getCountryCallingCode(country)
  const nationalNumber = parser.getNumber()?.nationalNumber ?? (source.startsWith('+') ? source.slice(1).replace(new RegExp(`^${callingCode}`), '') : source)
  const value = nationalNumber ? parser.getNumberValue() ?? `+${callingCode}${nationalNumber}` : ''
  // Do not discard an explicit international prefix before its country is resolved.
  const unresolvedInternational = source.startsWith('+') && !parsedCountry
  const display = unresolvedInternational ? draft : new AsYouType().input(value)
  const formatted = international || unresolvedInternational ? display : display.replace(new RegExp(`^\\+${callingCode}\\s?`), '')
  return { country, callingCode: `+${callingCode}`, nationalNumber, value, formatted, isPossible: parser.isPossible() }
}

/** Restrict edits using country metadata, while external model values remain available for validation. */
export function maskPhone(raw: string, selected: CountryCode, international: boolean): PhoneInputState {
  // libphonenumber accepts at most 17 national digits, plus 3 calling-code digits and '+'.
  let source = parseIncompletePhoneNumber(raw).slice(0, 21)
  while (source && validatePhoneNumberLength(source, phoneCountry(selected)) === 'TOO_LONG') source = source.slice(0, -1)
  const masked = readPhone(source, selected, international)
  // The RU/KZ mask has ten national digits; general +7 metadata also lists 14-digit formats.
  if (masked.callingCode === '+7' && masked.nationalNumber.length > 10) {
    return readPhone(`${masked.callingCode}${masked.nationalNumber.slice(0, 10)}`, masked.country, international)
  }
  return masked
}

export function phonePlaceholder(country: CountryCode, international: boolean): string {
  const example = getExampleNumber(phoneCountry(country), examples)
  const display = example?.formatInternational() ?? `+${getCountryCallingCode(country)}`
  return international ? display : display.replace(new RegExp(`^\\+${getCountryCallingCode(country)}\\s?`), '')
}
