/** Structural adapter for MentionJS. The application supplies the engine. */
export interface MentionInputOptions {
  dropdownClass?: string;
  emitInputOnProgrammaticChange?: boolean;
}
export interface MentionInputEngine {
  destroy(): void;
}
export interface MentionInputBinding<T extends MentionInputEngine> {
  readonly instance: T;
  destroy(): void;
}

const mounted = new WeakSet<HTMLElement>();
/** Owns the MentionJS instance, but not the editable element. */
export function mountMentionInput<O extends MentionInputOptions, T extends MentionInputEngine>(
  element: HTMLElement,
  create: (element: HTMLElement, options: O) => T,
  options: O,
): MentionInputBinding<T> {
  if (mounted.has(element)) throw new Error('Mention input is already mounted');
  const dropdownClass = [...new Set(['palm-ui-mention-dropdown', ...(options.dropdownClass ?? '').split(/\s+/).filter(Boolean)])].join(' ');
  mounted.add(element);
  let instance: T;
  try {
    instance = create(element, { ...options, dropdownClass, emitInputOnProgrammaticChange: options.emitInputOnProgrammaticChange ?? true });
  } catch (error) {
    mounted.delete(element);
    throw error;
  }
  let active = true;
  return {
    instance,
    destroy() {
      if (!active) return;
      active = false;
      try { instance.destroy(); }
      finally { mounted.delete(element); }
    },
  };
}
