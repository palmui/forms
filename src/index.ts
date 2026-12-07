export { textLimit, limitText } from './length.js';
export { finiteNumber, parseNumber, clampNumber, snapNumberToStep, stepNumber } from './number.js';
export { createCurrencyFormat, parseCurrency, finiteAmount, normalizeCurrencyNumber, formatCurrencyNumber, currencyCaret } from './currency.js';
export type { CurrencyFormat, CurrencyDraft } from './currency.js';
export { emailDomain, emailDomains, emailParts, validEmail, cleanEmail } from './email.js';
export { phoneCountry, phoneCountries, readPhone, maskPhone, phonePlaceholder } from './phone.js';
export type { CurrencyFormatOptions, CurrencyDisplay, CurrencyPosition, PhoneCountry, PhoneCountryOption, PhoneInputState } from './types.js';
export { createNumberController, mountNumberInput } from './number-controller.js';
export type { NumberController, NumberOptions, NumberState, NumberBinding } from './number-controller.js';
