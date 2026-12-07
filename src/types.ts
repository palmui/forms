import type { CountryCode } from 'libphonenumber-js';
export type CurrencyDisplay = 'symbol' | 'narrowSymbol' | 'code';
export type CurrencyPosition = 'auto' | 'start' | 'end';
export interface CurrencyFormatOptions {
  currency?: string | undefined;
  locale?: string | undefined;
  currencyDisplay?: CurrencyDisplay | undefined;
  precision?: number | undefined;
  useGrouping?: boolean | undefined;
}
export interface PhoneCountryOption {
  code: CountryCode;
  name: string;
  callingCode: string;
}
export interface PhoneInputState {
  country: CountryCode;
  callingCode: string;
  nationalNumber: string;
  value: string;
  formatted: string;
  isPossible: boolean;
}
export type PhoneCountry = CountryCode;
