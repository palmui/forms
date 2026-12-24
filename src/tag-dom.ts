import { createCleanupScope, createStore, listenFormReset, listenOutsideInteraction, listenToViewport, observeAnchorVisibility, viewportBounds, type ReadableStore } from '@palmui/core';
import { claim, on, createResetGuard } from './dom-lifecycle.js';
import { cleanTag, createTagInputRules, tagInputLabels, tagSeparator, type TagInputRuleOptions, type TagInputLabels, type TagInputBackspace, type TagInputSuggestion, type TagRejection } from './tag-input.js';

export interface TagBindingOptions extends TagInputRuleOptions {
  value?: readonly string[] | undefined;
  label?: string | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  placeholder?: string | undefined;
  name?: string | undefined;
  form?: string | undefined;
  appearance?: 'subtle' | 'filled' | 'transparent' | 'transparent-strong' | 'borderless' | 'borderless-raised' | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  chipVariant?: 'solid' | 'outline' | undefined;
  delimiters?: readonly string[] | undefined;
  backspace?: TagInputBackspace | undefined;
  labels?: Partial<TagInputLabels> | undefined;
  editable?: boolean | undefined;
  addOnBlur?: boolean | undefined;
  addOnPaste?: boolean | undefined;
  openOnFocus?: boolean | undefined;
  clearable?: boolean | undefined;
  required?: boolean | undefined;
  readonly?: boolean | undefined;
  disabled?: boolean | undefined;
  onChange?: ((values: readonly string[]) => void) | undefined;
  onReject?: ((rejection: TagRejection) => void) | undefined;
}
export interface TagInputState {
  readonly values: readonly string[];
  readonly draft: string;
  readonly issue: string;
  readonly editingIndex: number | null;
  readonly expanded: boolean;
}
export interface TagBinding extends ReadableStore<TagInputState> {
  readonly input: HTMLInputElement;
  setValue(values: readonly string[]): void;
  focus(options?: FocusOptions): void;
  destroy(): void;
}

let sequence = 0;
const equal = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const snapshotValues = (value: readonly string[]) => Object.freeze([...value]);

/** Owns only the generated field subtree. Caller-owned host children are preserved.
 * All user-provided strings are rendered as text; mount into a connected host. */
export function mountTagInput(host: HTMLElement, options: TagBindingOptions = {}): TagBinding {
  const doc = host.ownerDocument;
  if (!doc.defaultView || !host.isConnected) throw new Error('TagInput requires a connected host');
  const view = doc.defaultView;
  const scope = createCleanupScope(), rules = createTagInputRules(options);
  const hasSuggestions = rules.suggestions.length > 0;
  const baseline = snapshotValues(options.value ?? []);
  const messages = { ...tagInputLabels, ...options.labels };
  const delimiters = [...(options.delimiters ?? [',', ';'])];
  const separator = tagSeparator(delimiters), pasteSeparator = tagSeparator([...delimiters, '\r', '\n', '\t']);
  const joiner = (delimiters.find(Boolean) ?? ',') + ' ';
  let values = baseline, draft = '', issue = '', status = '', editingIndex: number | null = null;
  let requested = false, expanded = false, active = -1, composing = false, disposed = false, rendering = false;
  let rows: TagInputSuggestion[] = [], editor: HTMLInputElement | undefined, editDraft = '';
  let renderedValues: readonly string[] | undefined, renderedEditing: number | null = null;
  let renderedOptions: readonly TagInputSuggestion[] = [], renderedHidden: readonly string[] | undefined;
  let chipNodes: HTMLElement[] = [], removeButtons: HTMLButtonElement[] = [];

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '') => {
    const element = doc.createElement(tag); element.className = className; return element;
  };
  const message = (key: keyof TagInputLabels, tag = '') => (messages[key] ?? tagInputLabels[key]).replace(/\{tag\}|\{max\}/g, token => token === '{tag}' ? tag : String(rules.max));
  const field = make('div', 'palm-ui-field palm-ui-field--standard palm-ui-tag-input palm-ui-tag-input--native');
  field.classList.add('palm-ui-field-appearance--' + (options.appearance ?? 'filled'), 'palm-ui-field-size--' + (options.size ?? 'md'));
  let id: string;
  const tree = host.getRootNode() as Document | ShadowRoot;
  do { id = 'palm-ui-native-tags-' + ++sequence; } while (tree.getElementById?.(id) || tree.getElementById?.(id + '-list') || tree.getElementById?.(id + '-description'));
  const label = make('label', 'palm-ui-field__label');
  label.htmlFor = id; label.textContent = options.label ?? 'Теги';
  if (options.required) {
    const star = make('span', 'palm-ui-field__required');
    star.textContent = ' *'; star.setAttribute('aria-hidden', 'true'); label.append(star);
  }
  const box = make('div', 'palm-ui-input palm-ui-tag-input__box');
  box.dataset.chipVariant = options.chipVariant ?? 'solid';
  const input = make('input', 'palm-ui-tag-input__editor palm-ui-tag-input__draft');
  input.id = id; input.type = 'text'; input.autocomplete = 'off'; input.enterKeyHint = 'done';
  input.disabled = options.disabled ?? false;
  if (options.form !== undefined) input.setAttribute('form', options.form);
  if (options.required) input.setAttribute('aria-required', 'true');

  function iconButton(className: string, text: string) {
    const button = make('button', className);
    button.type = 'button'; button.setAttribute('aria-label', text);
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round');
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', 'M6 6l12 12M18 6L6 18');
    svg.append(path); button.append(svg); return button;
  }
  const clearButton = iconButton('palm-ui-tag-input__clear', message('clear'));
  const popup = make('div', 'palm-ui-dropdown-menu palm-ui-tag-input__popup');
  popup.id = id + '-list'; popup.setAttribute('role', 'listbox'); popup.setAttribute('aria-label', message('suggestions'));
  const topLayer = typeof popup.showPopover === 'function';
  if (topLayer) popup.setAttribute('popover', 'manual');
  popup.hidden = true;
  const footer = make('div', 'palm-ui-field__footer');
  const description = make('span'); description.id = id + '-description'; description.setAttribute('aria-live', 'polite'); footer.append(description);
  const hidden = make('span'); hidden.hidden = true;
  const announcer = make('span', 'palm-ui-tag-input__status'); announcer.setAttribute('role', 'status');
  box.append(input, clearButton); field.append(label, box, popup, footer, hidden, announcer);
  const locked = () => input.matches(':disabled') || Boolean(options.readonly);
  const atLimit = () => rules.max > 0 && values.length >= rules.max;
  const canEdit = () => !locked() && !atLimit();
  const state = (): TagInputState => Object.freeze({ values, draft, issue, editingIndex, expanded });
  const store = createStore<TagInputState>(state());

  function focus(focusOptions?: FocusOptions) { if (!disposed) input.focus(focusOptions); }
  function focusTag(index: number) {
    const button = removeButtons[index];
    if (button && !button.disabled) button.focus({ preventScroll: true });
    else focus({ preventScroll: true });
  }
  function replaceValues(next: readonly string[]) {
    if (!equal(values, next)) values = snapshotValues(next);
  }
  function renderChips() {
    if (renderedValues === values && renderedEditing === editingIndex) return;
    rendering = true;
    try {
      chipNodes.forEach(node => node.remove()); chipNodes = []; removeButtons = []; editor = undefined;
      values.forEach((value, index) => {
        const chip = make('span', 'palm-ui-tag-input__chip'); chip.dataset.chipIndex = String(index);
        if (editingIndex === index) {
          const edit = make('input', 'palm-ui-tag-input__editor');
          edit.type = 'text'; edit.value = editDraft; edit.setAttribute('aria-label', message('edit', rules.display(value)));
          chip.append(edit); editor = edit;
        } else {
          const text = make('span', 'palm-ui-tag-input__label');
          text.textContent = rules.display(value); text.title = rules.display(value); text.dataset.editIndex = String(index); chip.append(text);
          if (!options.readonly && !options.disabled) {
            const button = iconButton('palm-ui-tag-input__remove', message('remove', rules.display(value)));
            button.tabIndex = -1; button.dataset.tagIndex = String(index); removeButtons[index] = button; chip.append(button);
          }
        }
        chipNodes.push(chip); box.insertBefore(chip, input);
      });
      renderedValues = values; renderedEditing = editingIndex;
    } finally { rendering = false; }
  }
  function renderHidden() {
    if (renderedHidden === values) return;
    hidden.replaceChildren(...(options.name ? values.map(value => {
      const node = make('input'); node.type = 'hidden'; node.name = options.name!;
      node.value = value; node.disabled = Boolean(options.disabled);
      if (options.form !== undefined) node.setAttribute('form', options.form);
      return node;
    }) : []));
    renderedHidden = values;
  }
  function position() {
    if (!expanded || disposed) return;
    const rect = box.getBoundingClientRect(), viewport = viewportBounds(view!);
    if (!box.isConnected || rect.width <= 0 || rect.height <= 0 ||
        rect.bottom <= viewport.top || rect.top >= viewport.top + viewport.height ||
        rect.right <= viewport.left || rect.left >= viewport.left + viewport.width) { close(); return; }
    const margin = Math.min(12, viewport.width / 2, viewport.height / 2), gap = 8;
    const above = rect.top - viewport.top - margin, below = viewport.top + viewport.height - margin - rect.bottom;
    const top = below < 180 && above > below;
    const width = Math.min(rect.width, Math.max(0, viewport.width - 2 * margin));
    const maxHeight = Math.max(0, Math.min(400, viewport.height * .6, (top ? above : below) - gap));
    const left = Math.max(viewport.left + margin, Math.min(rect.left, viewport.left + viewport.width - margin - width));
    Object.assign(popup.style, { position:'fixed', inset:'auto', left:left+'px', top:(top ? rect.top-gap : rect.bottom+gap)+'px',
      width:width+'px', maxHeight:maxHeight+'px', transform:top?'translateY(-100%)':'none', margin:'0' });
    popup.dataset.placement = top ? 'top' : 'bottom';
  }
  function renderPopup() {
    rows = rules.filter(draft, values);
    const nextOpen = requested && canEdit() && editingIndex === null && rows.length > 0;
    if (!nextOpen) {
      expanded = false; active = -1;
      if (topLayer && popup.matches(':popover-open')) popup.hidePopover();
      popup.hidden = true;
      if (hasSuggestions) input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-controls'); input.removeAttribute('aria-activedescendant');
      return;
    }
    const sameRows = renderedOptions.length === rows.length && renderedOptions.every((option, i) => option.value === rows[i]?.value);
    if (!sameRows) {
      // Retire old rows before allocating IDs so filtering can reuse their
      // IDs while avoiding any caller-owned IDs in the same tree.
      popup.replaceChildren();
      popup.append(...rows.map((option, index) => {
        const node = make('div', 'palm-ui-dropdown-menu__item palm-ui-tag-input__option');
        const base = popup.id + '-' + index;
        let optionId = base, suffix = 0;
        while (tree.getElementById?.(optionId)) optionId = base + '-' + ++suffix;
        node.id = optionId; node.dataset.optionIndex = String(index); node.setAttribute('role', 'option');
        if (option.disabled) node.setAttribute('aria-disabled', 'true');
        const text = make('span'); text.textContent = option.label ?? option.value; node.append(text);
        if (option.description) {
          const details = make('span','palm-ui-tag-input__option-description'); details.textContent = option.description; node.append(details);
        }
        return node;
      }));
      renderedOptions = rows; popup.scrollTop = 0;
    }
    if (active >= rows.length || rows[active]?.disabled) active = -1;
    [...popup.children].forEach((node, i) => node.setAttribute('aria-selected', String(i === active)));
    expanded = true; popup.hidden = false;
    if (topLayer && !popup.matches(':popover-open')) popup.showPopover();
    input.setAttribute('aria-expanded', 'true'); input.setAttribute('aria-controls', popup.id);
    const activeId = active >= 0 ? popup.children[active]?.id : undefined;
    if (activeId) input.setAttribute('aria-activedescendant', activeId);
    else input.removeAttribute('aria-activedescendant');
    position();
  }
  function sync(notify = false) {
    if (disposed) return;
    renderChips(); renderHidden();
    if (!composing && input.value !== draft) input.value = draft;
    input.readOnly = Boolean(options.readonly) || atLimit();
    input.placeholder = input.readOnly ? '' : options.placeholder ?? 'Добавить тег';
    box.toggleAttribute('data-disabled', input.matches(':disabled'));
    clearButton.hidden = !options.clearable || locked() || (!values.length && !draft);
    if (hasSuggestions) { input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); }
    const error = options.error || issue, hint = atLimit() ? message('limit') : options.hint;
    field.toggleAttribute('data-invalid', Boolean(error));
    if (error) { field.dataset.invalid = 'true'; box.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-invalid', 'true'); }
    else { box.removeAttribute('aria-invalid'); input.removeAttribute('aria-invalid'); }
    footer.hidden = !error && !hint; description.className = 'palm-ui-field__' + (error ? 'error' : 'hint'); description.textContent = error || hint || '';
    if (!footer.hidden) input.setAttribute('aria-describedby', description.id); else input.removeAttribute('aria-describedby');
    input.setCustomValidity(options.required && !locked() && values.length === 0 ? message('required') : '');
    if (announcer.textContent !== status) announcer.textContent = status;
    renderPopup();
    const previous = store.getSnapshot(), next = state();
    if (previous.values !== next.values || previous.draft !== next.draft || previous.issue !== next.issue ||
        previous.editingIndex !== next.editingIndex || previous.expanded !== next.expanded) {
      store.setSnapshot(next);
      if (notify && previous.values !== values && !disposed && store.getSnapshot() === next) options.onChange?.(values);
    }
  }
  function close() { if (disposed) return; requested = false; active = -1; sync(); }
  function show() {
    if (disposed) return;
    requested = Boolean(options.openOnFocus || cleanTag(draft));
    sync();
  }
  function report(rejections: readonly TagRejection[]) {
    for (const rejection of rejections) { if (disposed) break; options.onReject?.(rejection); }
  }
  function commit(entries: readonly string[], remainder = ''): boolean {
    if (!canEdit() || disposed) return false;
    resetGuard.invalidate();
    const result = rules.append(entries, values);
    const last = result.rejections.at(-1);
    issue = last ? last.detail || message(last.reason, last.value) : '';
    if (result.added.length) {
      replaceValues(result.values);
      status = message('added', result.added.map(rules.display).join(', '));
      if (!result.rejected.length) issue = '';
    }
    draft = [...result.rejected, remainder].filter(Boolean).join(joiner);
    requested = false; active = -1;
    sync(true); report(result.rejections);
    return result.added.length > 0 && !result.rejected.length;
  }
  function commitDraft() {
    return commit(options.addOnPaste !== false && separator ? draft.split(separator) : [draft]);
  }
  function readDraft(split: boolean) {
    if (disposed || !canEdit()) { sync(); return; }
    resetGuard.invalidate();
    if (input.value === draft) return;
    draft = input.value; issue = ''; active = -1;
    const parts = split && separator ? draft.split(separator) : [draft];
    if (parts.length > 1) commit(parts.slice(0, -1), parts.at(-1) ?? '');
    if (disposed) return;
    if (options.restrictToSuggestions && cleanTag(draft)) active = rules.filter(draft, values).findIndex(option => !option.disabled);
    show();
  }
  function choose(index: number) {
    const option = rows[index];
    if (!option || option.disabled || !canEdit()) return false;
    const accepted = commit([option.value]);
    if (!disposed) {
      focus({ preventScroll:true });
      if (accepted && options.openOnFocus) { requested = true; sync(); }
    }
    return accepted;
  }
  function moveOption(step: number) {
    if (!canEdit()) return false;
    const enabled = rows.flatMap((row, i) => row.disabled ? [] : [i]);
    if (!enabled.length) return false;
    requested = true;
    const current = enabled.indexOf(active);
    const index = current < 0 ? (step > 0 ? 0 : enabled.length - 1) : (current + step + enabled.length) % enabled.length;
    active = enabled[index]!; sync();
    (popup.children[active] as HTMLElement | undefined)?.scrollIntoView?.({ block:'nearest' });
    return true;
  }
  function remove(index: number, returnFocus: 'tag' | 'input' | 'none' = 'input') {
    const value = values[index];
    if (disposed || locked() || value === undefined) return;
    resetGuard.invalidate();
    editingIndex = null; replaceValues(values.filter((_, i) => i !== index));
    issue = ''; status = message('removed', rules.display(value));
    requested = false; active = -1; sync(true);
    if (!disposed) {
      if (returnFocus === 'tag') focusTag(Math.min(index, values.length - 1));
      else if (returnFocus === 'input') focus({ preventScroll:true });
    }
  }
  function startEdit(index: number) {
    if (disposed || locked() || options.editable === false || values[index] === undefined) return;
    resetGuard.invalidate();
    editDraft = values[index]!;
    requested = false; active = -1; editingIndex = index; issue = ''; sync();
    if (!disposed) { editor?.focus({ preventScroll:true }); editor?.select(); }
  }
  function cancelEdit(returnFocus = false) {
    const index = editingIndex;
    if (index === null || disposed) return;
    resetGuard.invalidate();
    editingIndex = null; issue = ''; sync();
    if (returnFocus && !disposed) focusTag(index);
  }
  function saveEdit() {
    const index = editingIndex, text = editor?.value;
    if (index === null || text === undefined || locked() || disposed) return;
    if (!cleanTag(text)) { remove(index, 'tag'); return; }
    resetGuard.invalidate();
    const result = rules.candidate(text, values.filter((_, i) => i !== index));
    if (!result.accepted) {
      issue = result.rejection.detail || message(result.rejection.reason, result.rejection.value);
      sync(); report([result.rejection]); return;
    }
    editingIndex = null; issue = '';
    replaceValues(values.map((value, i) => i === index ? result.value : value));
    status = message('added', rules.display(result.value)); sync(true);
    if (!disposed) focusTag(index);
  }
  function backwards() { return view!.getComputedStyle(input).direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft'; }
  function inputKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || composing || locked() || event.altKey) return;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !event.ctrlKey && !event.metaKey && moveOption(event.key === 'ArrowDown' ? 1 : -1)) {
      event.preventDefault();
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault(); event.stopPropagation(); close();
    } else if (event.key === 'Enter' && canEdit()) {
      if (!(expanded && rows[active]) && !cleanTag(draft)) return;
      event.preventDefault();
      const accepted = expanded && active >= 0 ? choose(active) : commitDraft();
      if (accepted && !disposed && (event.ctrlKey || event.metaKey)) input.form?.requestSubmit();
    } else if (!event.ctrlKey && !event.metaKey && event.key === backwards() && values.length && input.selectionStart === 0 && input.selectionEnd === 0) {
      event.preventDefault(); close(); focusTag(values.length - 1);
    } else if (!event.ctrlKey && !event.metaKey && event.key === 'Backspace' && !draft && values.length) {
      event.preventDefault();
      const index = values.length - 1, mode = options.backspace ?? 'edit';
      if (mode === 'select') { close(); focusTag(index); }
      else {
        const last = values[index]!;
        if (mode === 'edit') draft = last;
        remove(index, 'none'); focus({ preventScroll:true });
      }
    }
  }
  function target(event: Event) { return event.target instanceof view!.Element ? event.target : null; }
  function indexAt(event: Event, selector: string, key: 'tagIndex' | 'editIndex' | 'optionIndex'): number {
    const element = target(event)?.closest<HTMLElement>(selector);
    if (!element || !field.contains(element)) return -1;
    const index = Number(element.dataset[key]);
    return Number.isInteger(index) && index >= 0 ? index : -1;
  }
  function key(event: KeyboardEvent) {
    if (event.target === input) { inputKey(event); return; }
    if (event.defaultPrevented || event.isComposing || locked() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target === editor) {
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        if (event.key === 'Escape') cancelEdit(true); else saveEdit();
      }
      return;
    }
    const index = indexAt(event, '[data-tag-index]', 'tagIndex');
    if (index < 0) return;
    const back = backwards(), forward = back === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === 'F2' && options.editable !== false) startEdit(index);
    else if (event.key === 'Delete' || event.key === 'Backspace') remove(index, 'tag');
    else if (event.key === back) focusTag(Math.max(0, index - 1));
    else if (event.key === forward) focusTag(index + 1);
    else if (event.key === 'Home') focusTag(0);
    else if (event.key === 'End') focusTag(values.length - 1);
    else if (event.key === 'Escape') focus({preventScroll:true});
    else return;
    event.preventDefault();
  }
  function clear() {
    if (locked() || disposed) return;
    resetGuard.invalidate();
    composing = false; editingIndex = null; draft = ''; issue = ''; status = message('cleared');
    requested = false; active = -1; replaceValues([]); sync(true); focus({ preventScroll:true });
  }
  function reset(next: readonly string[], notify: boolean) {
    if (disposed) return;
    composing = false; editingIndex = null; draft = ''; issue = ''; status = ''; requested = false; active = -1;
    replaceValues(next); sync(notify);
  }
  const resetGuard = createResetGuard(() => reset(baseline, true), () => {
    if (disposed) return;
    sync();
    if (editor && editor.value !== editDraft) editor.value = editDraft;
  });
  try {
    claim(scope, [host]); scope.add(store.destroy); host.append(field); scope.add(() => field.remove());
    on(scope, input, 'focus', show); on(scope, input, 'click', show);
    on(scope, input, 'input', event => { if (!composing && !(event as InputEvent).isComposing) readDraft(options.addOnPaste !== false || (event as InputEvent).inputType !== 'insertFromPaste'); });
    on(scope, input, 'compositionstart', () => { composing = canEdit(); if (composing) resetGuard.invalidate(); });
    on(scope, input, 'compositionend', () => { const was = composing; composing = false; if (was) readDraft(true); else sync(); });
    on(scope, input, 'paste', event => {
      if (options.addOnPaste === false || !canEdit() || !pasteSeparator || composing) return;
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!pasteSeparator.test(text)) return;
      event.preventDefault();
      const combined = input.value.slice(0, input.selectionStart ?? 0) + text + input.value.slice(input.selectionEnd ?? input.value.length);
      commit(combined.split(pasteSeparator));
    });
    on(scope, input, 'invalid', () => { if (options.required && !values.length) { issue = message('required'); sync(); } });
    on(scope, box, 'keydown', key);
    on(scope, box, 'click', event => {
      if (event.target === box) { focus(); return; }
      const index = indexAt(event, '[data-tag-index]', 'tagIndex');
      if (index >= 0) remove(index);
    });
    on(scope, box, 'dblclick', event => { const i = indexAt(event, '[data-edit-index]', 'editIndex'); if (i >= 0) startEdit(i); });
    on(scope, box, 'pointerup', event => { if (event.pointerType === 'touch') { const i = indexAt(event, '[data-edit-index]', 'editIndex'); if (i >= 0) startEdit(i); } });
    on(scope, box, 'input', event => {
      if (!editor || event.target !== editor) return;
      resetGuard.invalidate(); editDraft = editor.value;
      if (issue) { issue = ''; sync(); }
    });
    on(scope, box, 'focusout', event => {
      if (rendering || disposed) return;
      if (event.target === editor) cancelEdit();
      const next = event.relatedTarget;
      if (next instanceof view!.Node && field.contains(next)) return;
      if (options.addOnBlur !== false && canEdit() && !composing && cleanTag(draft)) commitDraft();
      else close();
    });
    on(scope, clearButton, 'click', clear);
    on(scope, popup, 'mousedown', event => { if (indexAt(event, '[data-option-index]', 'optionIndex') >= 0) event.preventDefault(); });
    on(scope, popup, 'click', event => { const i = indexAt(event, '[data-option-index]', 'optionIndex'); if (i >= 0) choose(i); });
    scope.add(listenOutsideInteraction([field], () => { if (expanded) close(); }, false));
    scope.add(listenFormReset(input, resetGuard));
    scope.add(listenToViewport(view, position, event => { if (!event.composedPath().includes(popup)) position(); }, position, [box]));
    scope.add(observeAnchorVisibility(box, () => { if (expanded) close(); }));
    if (view.ResizeObserver) {
      const observer = new view.ResizeObserver(position); observer.observe(box); scope.add(() => observer.disconnect());
    }
    sync();
  } catch (error) { scope.dispose(); throw error; }
  return {
    input, getSnapshot:store.getSnapshot, subscribe:store.subscribe, focus,
    setValue(next) { if (disposed) return; resetGuard.invalidate(); if (!equal(next, values)) reset(next, false); else sync(); },
    destroy() { if (disposed) return; disposed = true; scope.dispose(); },
  };
}
