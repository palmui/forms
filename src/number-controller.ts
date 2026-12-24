import { createStore, listenFormReset, createCleanupScope, type ReadableStore } from '@palmui/core';
import { clampNumber, finiteNumber, parseNumber, stepNumber } from './number.js';
import { createResetGuard } from './dom-lifecycle.js';

export interface NumberOptions {
  value?: number | null | undefined;
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  readonly?: boolean | undefined;
  onChange?: ((value: number | null) => void) | undefined;
}
export interface NumberState {
  readonly value: number | null;
  readonly draft: string;
  readonly valid: boolean;
  readonly error: 'required' | 'number' | 'min' | 'max' | 'range' | null;
}
export interface NumberController extends ReadableStore<NumberState> {
  configure(options: NumberOptions): void;
  setValue(value: number | null): void;
  edit(text: string): void;
  commit(): void;
  step(direction: -1 | 1, multiplier?: number): void;
  reset(): void;
  destroy(): void;
}
interface NumberBounds { readonly min: number | undefined; readonly max: number | undefined; readonly invalid: boolean }
const numberInternals = new WeakMap<NumberController, {
  revision(): number;
  bounds: ReadableStore<NumberBounds>;
}>();
const display = (value: number | null) => value === null ? '' : String(value);
export function createNumberController(initial: NumberOptions = {}): NumberController {
  let options = { ...initial };
  const baseline = finiteNumber(initial.value);
  let disposed = false, revision = 0;
  function bounds(): NumberBounds {
    const min = finiteNumber(options.min) ?? undefined;
    const max = finiteNumber(options.max) ?? undefined;
    return { min, max, invalid: min !== undefined && max !== undefined && min > max };
  }
  function state(value: number | null, draft: string): NumberState {
    const { min, max, invalid } = bounds();
    const parsed = parseNumber(draft);
    const error = options.disabled || options.readonly ? null : invalid ? 'range' :
      parsed === undefined ? 'number' : parsed === null ? options.required ? 'required' : null :
      min !== undefined && parsed < min ? 'min' : max !== undefined && parsed > max ? 'max' : null;
    return Object.freeze({ value, draft, valid: error === null, error });
  }
  const store = createStore<NumberState>(state(baseline, display(baseline)));
  // Bound metadata changes independently of the public value snapshot.
  const boundsStore = createStore<NumberBounds>(bounds());
  function blocked() { return disposed || options.disabled || options.readonly || bounds().invalid; }
  function publish(value: number | null, draft: string, notify: boolean) {
    if (disposed) return;
    revision++;
    const previous = store.getSnapshot();
    const next = state(value, draft);
    if (Object.is(previous.value, next.value) && previous.draft === next.draft && previous.error === next.error) return;
    store.setSnapshot(next);
    if (notify && !Object.is(previous.value, next.value) && !disposed && store.getSnapshot() === next) options.onChange?.(next.value);
  }
  function setValue(value: number | null) { const next = finiteNumber(value); publish(next, display(next), false); }
  const controller: NumberController = {
    getSnapshot: store.getSnapshot, subscribe: store.subscribe,
    configure(next) {
      if (disposed) return;
      options = { ...next };
      const previousBounds = boundsStore.getSnapshot(), nextBounds = bounds();
      if (previousBounds.min !== nextBounds.min || previousBounds.max !== nextBounds.max) boundsStore.setSnapshot(nextBounds);
      const previous = store.getSnapshot();
      if (options.disabled || options.readonly) publish(previous.value, display(previous.value), false);
      else publish(previous.value, previous.draft, false);
    },
    setValue,
    edit(text) {
      if (blocked()) return;
      const parsed = parseNumber(text);
      publish(parsed === undefined ? store.getSnapshot().value : parsed, text, parsed !== undefined);
    },
    commit() {
      if (blocked()) return;
      const previous = store.getSnapshot();
      const parsed = parseNumber(previous.draft);
      const value = parsed === undefined ? previous.value : parsed;
      const { min, max } = bounds();
      const next = value === null ? null : clampNumber(value, min, max);
      publish(next, display(next), true);
    },
    step(direction, multiplier = 1) {
      if (blocked()) return;
      const { min, max } = bounds();
      const step = finiteNumber(options.step);
      const next = stepNumber(store.getSnapshot().value ?? 0, step !== null && step > 0 ? step : 1, direction, min, max, false, multiplier);
      publish(next, display(next), true);
    },
    reset() { publish(baseline, display(baseline), true); },
    destroy() { if (!disposed) { disposed = true; boundsStore.destroy(); store.destroy(); } },
  };
  numberInternals.set(controller, { revision: () => revision, bounds: boundsStore });
  return controller;
}

export interface NumberBinding { readonly controller: NumberController; destroy(): void }
/** Enhances a caller-owned text input; does not create markup or own an external controller. */
export function mountNumberInput(input: HTMLInputElement, controller: NumberController): NumberBinding {
  if (input.type !== 'text') throw new TypeError('Number input binding requires type=text');
  const scope = createCleanupScope();
  const internals = numberInternals.get(controller);
  let composing = false;
  const previous = ['role', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow'].map(name => [name, input.getAttribute(name)] as const);
  const previousValidity = input.validity.customError ? input.validationMessage : '';
  function syncBounds() {
    if (scope.disposed || !internals) return;
    const { min, max, invalid } = internals.bounds.getSnapshot();
    for (const [name, value] of [['aria-valuemin', min], ['aria-valuemax', max]] as const) {
      if (invalid || value === undefined) input.removeAttribute(name);
      else input.setAttribute(name, String(value));
    }
  }
  function sync() {
    if (scope.disposed) return;
    const state = controller.getSnapshot();
    if (!composing && input.value !== state.draft) input.value = state.draft;
    if (state.value === null) input.removeAttribute('aria-valuenow');
    else input.setAttribute('aria-valuenow', String(state.value));
    input.setCustomValidity(state.error ?? '');
  }
  function on<K extends keyof HTMLElementEventMap>(name: K, callback: (event: HTMLElementEventMap[K]) => void) {
    input.addEventListener(name, callback);
    scope.add(() => input.removeEventListener(name, callback));
  }
  const resetGuard = createResetGuard(() => { composing = false; controller.reset(); sync(); }, sync);
  try {
    input.setAttribute('role', 'spinbutton');
    scope.add(() => { for (const [name, value] of previous) { if (value === null) input.removeAttribute(name); else input.setAttribute(name, value); } input.setCustomValidity(previousValidity); });
    scope.add(controller.subscribe(sync));
    if (internals) {
      scope.add(internals.bounds.subscribe(syncBounds));
      syncBounds();
    }
    scope.add(listenFormReset(input, { capture() {
      const snapshot = controller.getSnapshot(), revision = internals?.revision();
      const reset = resetGuard.capture();
      return () => {
        if (controller.getSnapshot() !== snapshot || internals?.revision() !== revision) sync();
        else reset();
      };
    } }));
    on('compositionstart', () => { composing = true; resetGuard.invalidate(); });
    on('compositionend', () => { composing = false; resetGuard.invalidate(); controller.edit(input.value); sync(); });
    on('input', event => { if (!composing && !(event as InputEvent).isComposing) { resetGuard.invalidate(); controller.edit(input.value); sync(); } });
    on('blur', () => { composing = false; controller.commit(); sync(); });
    on('keydown', event => {
      if (event.defaultPrevented || event.isComposing || composing || input.disabled || input.readOnly || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); resetGuard.invalidate(); controller.step(event.key === 'ArrowUp' ? 1 : -1); sync(); }
    });
    sync();
  } catch (error) { scope.dispose(); throw error; }
  return { controller, destroy: scope.dispose };
}
