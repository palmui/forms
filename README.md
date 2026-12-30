# Palm UI Forms

Native form bindings and headless TypeScript utilities for text, number, currency, email, phone, OTP, password, search, tags and mentions. Use the value algorithms independently or mount interactive fields without Vue.

## Setup

Source-package documentation for 0.1.0; registry availability is not assumed. Obtain compatible source-built archives of core, tokens, styles, forms, and optionally select (for the themed email suggestion stylesheet); the [gallery bootstrap](https://github.com/palmui/palmui.github.io/blob/main/scripts/bootstrap.mjs) records a pinned dependency set and packaging order. Install the matching archives in the consumer application. For styled DOM controls, import:

```ts
import '@palmui/tokens/palm.css';
import '@palmui/styles/index.css';
import '@palmui/forms/styles.css';
```

## Usage

```ts
import { stepNumber } from '@palmui/forms/number';

stepNumber(0.1, 0.1, 1, 0, 1); // 0.2
```

For native fields, load the CSS in the application entry. Number and currency utilities can be used without a DOM or CSS.

Native reset subscriptions follow connected moves between DOM roots after mutation delivery. When moving a control to a new root and different form owner, allow mutation delivery before resetting the new form. If reattaching a previously detached subtree or requiring a same-task reset on an unknown new owner, remount the binding after relocation. The same known form may be moved and reset synchronously.

## API overview

### Value algorithms and assessment

The root and focused subpaths (`number`, `length`, `currency`, `email`, `phone`, `otp`, `tag-input`, `password-assessment`, `password-worker`) expose pure value operations and controllers. `createNumberController` supports edit, commit, reset, step, validity and authoritative `setValue`; `mountNumberInput` binds a caller-owned input. For controllers created by `createNumberController`, the binding synchronizes effective ARIA bounds on configuration changes and restores the original attributes on disposal. For custom controllers, callers supply their own range attributes. `stepNumber` and `snapNumberToStep` use decimal step arithmetic and reject invalid bounds or steps. The password worker factory is provided by the renderer/bundler; no browser global or dictionary is initialized on importing the main entry. Use `@palmui/forms/password` inside the worker for the local zxcvbn estimator. Password text is never included in the public strength snapshot. Superseded assessments receive AbortSignal; only the current evaluation can publish a ready score. An old score may be retained while a new password is pending with identical configuration.

### compound bindings

`mountOtpInput({inputs,hidden,...})` enhances 1–32 caller-owned text/password slots using the independent OTP algorithms. Slots must be unnamed; the hidden input owns the submitted value. It exposes immutable snapshots, `setValue`, `focus`, `subscribe` and `destroy`. Native input, composition, paste, navigation, validation and form reset are handled without Vue. If any slot is effectively disabled (including by a containing fieldset), the binding treats the group as disabled and omits the canonical value from form submission. Read-only slots do not disable submission. After changing caller-owned disabled or read-only state, call `refresh()` to synchronize group validity and submission.

`mountEmailInput({input,domains,...})` supports a plain email editor with native datalist suggestions. Combined mode takes an unnamed text editor, an unnamed domain select and a named canonical hidden field belonging to the same form. In combined mode the binding owns the select's option children while mounted and restores the original children on teardown. Accessible labels and surrounding visual markup belong to the caller. Values remain in the DOM on destroy; owned listeners, generated datalist, attributes and custom validity are restored. The plain native datalist is not the custom Vue suggestion popup. The phone, currency and password bindings are also available.

- `mountPhoneInput({input,hidden,country,countrySelect,countries,...})` formats phone digits, preserves a canonical submitted international value, supports country selection, validation and digit-aware deletion. Supply an unnamed tel/text input and a named hidden field. A country select is optional; when supplied its unnamed options are managed and restored.
- `mountCurrencyInput({input,hidden,currency,locale,precision,min,max,step,...})` provides localized editing and display, canonical decimal submission, exact step commands and optional native step buttons. It validates rather than silently clamps typed out-of-range amounts; incomplete drafts do not replace the last accepted amount. It is not a decimal accounting type: the existing number precision contract applies.
- `mountPasswordInput({input,toggle,estimator,...})` manages visibility and cancellable strength assessment. By default it lazily loads the local estimator on the main thread; pass a worker-backed estimator from `createPasswordWorkerEstimator` for off-thread computation. No password is included in the strength snapshot, logged or sent remotely. Native HTML owns password submission and required/length constraints.

The caller supplies surrounding markup, accessible labels and optional status visuals. Do not mount multiple bindings on the same elements. Dynamic form-owner changes and dynamic disabled/readonly attributes should be followed by a model update or remount. Native and Vue renderers have different rendering and slot contracts.

For compound Email and Phone, synchronously update the binding after changing an ancestor fieldset's disabled state, including re-enabling it, **before** reading FormData or requesting submission. This is required even if the hidden field and picker are siblings of the fieldset; an unchanged value does not emit a change callback. For example:

```ts
fieldset.disabled = true;
email.setValue(email.getSnapshot().value);
// After enabling the fieldset, use the same synchronization step.
fieldset.disabled = false;
email.setValue(email.getSnapshot().value);
// Apply the same pattern to a Phone binding.
```

### Tag input rules

`createTagInputRules(options)` provides framework-independent canonical suggestions, accent/case-insensitive filtering, validation and batch insertion. Its `suggestions` and `filter()` return detached suggestion records, including keyword arrays. Its `candidate()` and `append()` return explicit acceptance/rejection results without mutating the caller's values. For editing, pass the other tags to `candidate()`. `tagSeparator()` handles literal delimiters. Tag styles are available at `@palmui/forms/tag-input.css` (use together with the base form and popup styles). Disabled suggestions cannot be inserted by typing their value or label.

### Native TagInput

`mountTagInput(host, options)` renders a complete labeled field into a connected host and preserves its existing children. It shares the tag rules with Vue and supports suggestions, Unicode matching, literal delimiters, paste, editing, Backspace modes, repeated named hidden controls, native required validation and form reset. Use `getSnapshot()`, `subscribe()`, `setValue(values)`, `focus()` and `destroy()`. User changes trigger `onChange(values)`; external replacements do not. `onReject(rejection)` reports the reason and optional validation message. Import the tokens, base styles, `@palmui/forms/styles.css` and `@palmui/popover/dropdown-menu.css` for the styled popup. The binding uses the native popover top layer when supported, with fixed positioning as a fallback. Options are set at mount time; destroy and remount to change them. Vue-specific transition groups and slots are not implemented by this binding.

### Native NumberInput field

`mountNumberField(host, options)` composes the existing number controller, native input, shared field styles and steppers. It supports exact decimal steps, PageUp/PageDown, Home/End, wheel modes, optional looping, pointer repetition, form reset and partial `update`. The `input` and `value` getters and `stepUp`/`stepDown` methods are available; `destroy` removes only the owned field. `bindPressRepeat` can also be reused by adapters that own their button markup. Load the tokens, shared styles and `@palmui/forms/styles.css`.

### Native text fields

`mountTextInput` owns a stable native input shell, optional IMask pattern, raw form value, adornments and reset lifecycle. `mountField` owns label/hint/error/counter presentation; `mountInputField` composes both. `mountInputGroup` accepts caller-owned segment nodes via `setSegments`. External updates are silent, and `destroy` removes the owned subtree. The pure `textMaskValue` and `fieldCounter` models can be reused by framework adapters.

### Native SearchInput

Import `mountSearchInput` from `@palmui/forms/search`. SearchInput shares Core popup geometry with Select and Vue without importing the optional Select JavaScript package. `renderPanel(panel,{query,loading,close})` renders application-owned results and may return cleanup. It supports focus/click opening, outside dismissal, Escape, clearing, loading announcements and `onSearch` on Enter. Load `@palmui/forms/styles.css`. External updates are silent.

The context's `close()` is valid for the lifetime of that renderer, including updates to a retained panel. If focus was inside the panel, this callback restores input focus unless the application moved it elsewhere. Use the binding's `close()` to dismiss the currently open panel.

For a stateful search panel, `renderPanel` may return `{ update(context), destroy() }`. The existing panel and focused controls are retained while its renderer identity is unchanged. Legacy renderers returning a cleanup function continue to remount on updates. `close(true)` restores input focus without reopening the panel. Synchronous `show()` calls from panel cleanup are ignored while the close is in progress; the panel can be opened again after close returns.

### Native OTP presentation

`mountOtpField(host, options)` composes `mountOtpInput` with the shared slot, digit, caret and status-ring styles. It exposes stable `inputs`, a canonical `value`, partial `update`, `focus` and `destroy`. Status is application-owned (`idle`, `success`, `error`); completion emits the code without assuming it is correct. Length/type/form changes rebuild the slot binding while preserving the original form reset baseline. A structure-only rebuild does not cancel a pending native reset; an explicit value update or newer edit takes precedence. A focused eligible logical slot is restored when the rebuild itself removes focus, without moving focus back from another control. Use the independent Forms stylesheet.

Currency bindings accept optional `holdToRepeat: true`. Repetition uses the same pointer capture and cleanup contract as NumberInput and the Vue steppers. Low-level callers omitting the option retain single-step click behavior.

### Native PasswordInput field

`mountPasswordField(host, options)` composes Field, TextInput and the shared password assessment. It supports masked/visible text, adornments, underline variant, character counter, segmented/progress strength display, optional debounce and a custom cancellable estimator. The default estimator is lazy and local. Form reset restores the original value and hides the password. Only score/status are published by the assessment; callers should not store or log password values. `update` accepts partial settings, `setVisible` changes visibility silently, and `destroy` cancels outstanding assessment work and releases DOM ownership.

### Mention input

Use the independent [MentionJS](https://github.com/Shelamkoff/mentionjs) 2.x engine with a Palm UI textarea or contenteditable element. The adapter does not duplicate mention parsing, async search, selection or editor lifecycle.

```ts
import MentionJS from '@shelamkoff/mentionjs';
import '@shelamkoff/mentionjs/dist/mention.min.css';
import '@palmui/forms/mention-input.css';
import { mountMentionInput } from '@palmui/forms/mention';

// Given a connected textarea and an application-owned user search provider:
const binding = mountMentionInput(textarea, (element, options: MentionJS.MentionJSOptions) => new MentionJS(element, options), {
  searchFunction: async query => users.filter(user => user.name.toLowerCase().includes(query.toLowerCase())),
});
// Read committed mentions with binding.instance.getMentions().
// On teardown: binding.destroy();
```

Install MentionJS separately. Apply Palm tokens to the document root because MentionJS renders its dropdown in the document body. For contenteditable, add the `palm-ui-mention-editor` class. The engine's programmatic input events are enabled by default; pass false to opt out.

### Themed plain email suggestions

Pass `suggestionPopup: { anchor, label, appearance }` to `mountEmailInput` for a Palm-themed editable combobox instead of a browser datalist. The connected `anchor` must contain the editor. Import `@palmui/select/styles.css` along with Forms styles. Arrow keys, Enter, Escape, Tab, pointer selection, IME composition and viewport changes are managed by the binding; destroy restores the original editor attributes. The existing datalist mode remains available when this option is omitted.

## Component guides

[number input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/number-input.md) · [currency input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/currency-input.md) · [phone input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/phone-input.md) · [email input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/email-input.md) · [otp input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/otp-input.md) · [password input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/password-input.md) · [tag input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/tag-input.md) · [search input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/search-input.md) · [mention input](https://github.com/palmui/palmui.github.io/blob/main/docs/components/mention-input.md). [Vue adapter](https://github.com/palmui/vue/tree/main/packages/forms). The gallery uses pinned dependencies; its examples are not a complete reference for every source revision.

MIT — [license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md).
