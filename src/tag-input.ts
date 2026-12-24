export interface TagInputSuggestion {
  value: string
  label?: string
  description?: string
  keywords?: readonly string[]
  disabled?: boolean
}

export type TagInputBackspace = 'edit' | 'select' | 'remove'
export type TagInputRejectReason = 'invalid' | 'duplicate' | 'limit' | 'notInList'

export const tagInputLabels = {
  remove: 'Удалить {tag}',
  edit: 'Изменить {tag}',
  added: 'Добавлено: {tag}',
  removed: 'Удалено: {tag}',
  cleared: 'Теги удалены',
  clear: 'Очистить теги',
  suggestions: 'Подсказки для тегов',
  invalid: 'Недопустимый тег «{tag}»',
  duplicate: 'Тег «{tag}» уже добавлен',
  notInList: 'Выберите тег из подсказок',
  limit: 'Достигнут лимит тегов ({max})',
  required: 'Добавьте хотя бы один тег',
}

export type TagInputLabels = typeof tagInputLabels

/** Rendering-independent rules used by DOM and framework adapters. */
export interface TagInputRuleOptions {
  suggestions?: readonly (string | TagInputSuggestion)[];
  max?: number;
  allowDuplicates?: boolean;
  restrictToSuggestions?: boolean;
  transform?: (tag: string) => string;
  validate?: (tag: string, tags: readonly string[]) => boolean | string;
}

export interface TagRejection {
  readonly raw: string;
  readonly value: string;
  readonly reason: TagInputRejectReason;
  readonly detail?: string;
}

export type TagCandidate =
  | { readonly accepted: true; readonly value: string }
  | { readonly accepted: false; readonly rejection: TagRejection };

export interface TagAppendResult {
  readonly values: readonly string[];
  readonly added: readonly string[];
  /** Draft entries to retain; duplicates are skipped during bulk insertion. */
  readonly rejected: readonly string[];
  readonly rejections: readonly TagRejection[];
}

export const cleanTag = (value: string): string => value.trim().replace(/\s+/gu, ' ');
export const tagKey = (value: string): string => cleanTag(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export function tagLimit(max?: number): number {
  return typeof max === 'number' && Number.isFinite(max) ? Math.max(0, Math.floor(max)) : 0;
}

/** Longest delimiters first; all delimiters are literal, not regex fragments. */
export function tagSeparator(delimiters: readonly string[]): RegExp | undefined {
  const escaped = [...new Set(delimiters.filter(Boolean))].sort((a, b) => b.length - a.length)
    .map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return escaped.length ? new RegExp(escaped.join('|'), 'u') : undefined;
}

function copySuggestion(option: TagInputSuggestion): TagInputSuggestion {
  return { ...option, ...(option.keywords ? { keywords: [...option.keywords] } : {}) };
}

export function createTagInputRules(options: TagInputRuleOptions = {}) {
  const max = tagLimit(options.max);
  const allowDuplicates = options.allowDuplicates ?? false;
  const restrict = options.restrictToSuggestions ?? false;
  const { transform, validate } = options;
  const byValue = new Map<string, TagInputSuggestion>();
  const byLabel = new Map<string, TagInputSuggestion>();
  for (const raw of options.suggestions ?? []) {
    const option: TagInputSuggestion = typeof raw === 'string' ? { value: raw } : copySuggestion(raw);
    const key = tagKey(option.value);
    if (!key || byValue.has(key)) continue;
    byValue.set(key, option);
    const label = option.label ? tagKey(option.label) : '';
    if (label && !byLabel.has(label)) byLabel.set(label, option);
  }
  const suggestions: readonly TagInputSuggestion[] = [...byValue.values()];
  const display = (value: string): string => byValue.get(tagKey(value))?.label ?? value;

  function filter(draft: string, current: readonly string[]): TagInputSuggestion[] {
    const query = tagKey(draft);
    const keys = allowDuplicates ? undefined : new Set(current.map(tagKey));
    return suggestions.filter(option => {
      if (keys?.has(tagKey(option.value))) return false;
      return [option.label, option.value, ...(option.keywords ?? [])].some(text => Boolean(text && tagKey(text).includes(query)));
    }).map(copySuggestion);
  }

  function candidate(raw: string, current: readonly string[], seen: ReadonlySet<string> = new Set(current.map(tagKey))): TagCandidate {
    const prepared = cleanTag(transform ? transform(cleanTag(raw)) : raw);
    const key = tagKey(prepared);
    const suggestion = byValue.get(key) ?? byLabel.get(key);
    const value = suggestion && !suggestion.disabled ? suggestion.value : prepared;
    const reject = (reason: TagInputRejectReason, detail?: string): TagCandidate => ({
      accepted: false,
      rejection: { raw, value: value || raw, reason, ...(detail ? { detail } : {}) },
    });
    if (!prepared) return reject('invalid');
    if (suggestion?.disabled || (restrict && !suggestion)) return reject('notInList');
    if (!allowDuplicates && seen.has(tagKey(value))) return reject('duplicate');
    if (max && current.length >= max) return reject('limit');
    const valid = validate?.(value, [...current]);
    if (valid === false || typeof valid === 'string') return reject('invalid', typeof valid === 'string' ? valid : undefined);
    return { accepted: true, value };
  }

  function append(entries: readonly string[], current: readonly string[]): TagAppendResult {
    const next = [...current];
    const seen = new Set(next.map(tagKey));
    const added: string[] = [];
    const rejected: string[] = [];
    const rejections: TagRejection[] = [];
    for (const raw of entries) {
      if (!cleanTag(raw)) continue;
      const result = candidate(raw, next, seen);
      if (!result.accepted) {
        rejections.push(result.rejection);
        if (result.rejection.reason !== 'duplicate' || entries.length === 1) rejected.push(raw.trim());
      } else {
        next.push(result.value);
        seen.add(tagKey(result.value));
        added.push(result.value);
      }
    }
    return { values: next, added, rejected, rejections };
  }

  return { max, get suggestions(): readonly TagInputSuggestion[] { return suggestions.map(copySuggestion); }, display, filter, candidate, append };
}

export type TagInputRules = ReturnType<typeof createTagInputRules>;
