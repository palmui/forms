/** Normalize suggestions only; preserve local-part spelling and case. */
export function emailDomain(raw: string): string {
  const value = raw.trim().replace(/^@/, '').toLowerCase()
  if (!value || /[\s/:?#@\\%]/.test(value)) return ''
  try {
    // A nonnumeric suffix keeps URL's IDNA conversion without IPv4 shorthand normalization.
    const suffix = '.invalid'
    const normalized = new URL(`http://${value}${suffix}`).hostname
    if (!normalized.endsWith(suffix)) return ''
    const hostname = normalized.slice(0, -suffix.length)
    return hostname.length <= 253 && hostname.split('.').every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label)) ? hostname : ''
  } catch { return '' }
}

export function emailDomains(domains: readonly string[]): string[] {
  return [...new Set(domains.map(emailDomain).filter(Boolean))]
}

export function emailParts(value: string): { localPart: string; domain: string } {
  const at = value.indexOf('@')
  return at < 0 ? { localPart: value, domain: '' } : { localPart: value.slice(0, at), domain: value.slice(at + 1) }
}

/** Same basic address grammar as HTML email inputs; this is syntax, not deliverability. */
export function validEmail(value: string): boolean {
  return /^[a-z\d.!#$%&'*+\-/=?^_`{|}~]+@[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)*$/i.test(value)
}

export function cleanEmail(value: string): string {
  return value.replace(/[\r\n]/g, '').replace(/^[\t\f ]+|[\t\f ]+$/g, '')
}

export interface EmailSuggestion { readonly domain:string;readonly address:string }
/** Plain-mode completions preserve the local part and never reinterpret an invalid address. */
export function emailSuggestions(value:string,presets:readonly string[]):EmailSuggestion[] {
  const at=value.indexOf('@');
  if(at<1||at!==value.lastIndexOf('@'))return [];
  const {localPart,domain}=emailParts(value);
  if(!validEmail(localPart+'@example.com'))return [];
  const prefix=domain.toLowerCase();
  return emailDomains(presets).filter(item=>item.startsWith(prefix)&&item!==prefix).map(item=>({domain:item,address:localPart+'@'+item}));
}
