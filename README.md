# Palm UI Forms

Independent TypeScript value algorithms and native form bindings. No Vue or React imports. Use @palmui/tokens and @palmui/styles for styling.

The first extraction contains exact decimal step arithmetic, numeric draft parsing, localized currency formatting and parsing, UTF-16 limits, email syntax/domain helpers and libphonenumber-based phone formatting. Subpath imports allow consumers to avoid loading unrelated phone metadata. The number controller owns a stable immutable snapshot, edits, commit, reset, step, validity and authoritative setValue; mountNumberInput binds a caller-owned text input. A framework renderer can instead use the headless contract. This is the initial vertical slice, not yet the complete Input/Currency/Email/Phone/OTP component suite. The existing gallery's Vue adapters will progressively use these same algorithms.

Run npm test after installing a pinned @palmui/core archive; CI builds and verifies the independent package. npm publication is pending.

## Shared component styles

Import `@palmui/tokens/palm.css`, `@palmui/styles/index.css` and `@palmui/forms/styles.css`. Individual form CSS modules are also exported. Their visual contracts retain the input group, number/currency steppers, field underline, email, phone, OTP, password and search presentations; their DOM behavior is migrated separately.

## Compound input logic

OTP normalization and slot edits, email completions, password assessment scheduling and lazy worker transport are shared framework-independent modules. The password worker factory is provided by the renderer/bundler; no browser global or dictionary is initialized on importing the main entry. Use `@palmui/forms/password` inside the worker for the local zxcvbn estimator. Password text is never included in the public strength snapshot. Superseded assessments receive AbortSignal; only the current evaluation can publish a ready score. An old score may be retained while a new password is pending with identical configuration.

## Native compound bindings

`mountOtpInput({inputs,hidden,...})` enhances 1–32 caller-owned text/password slots using the independent OTP algorithms. Slots must be unnamed; the hidden input owns the submitted value. It exposes immutable snapshots, `setValue`, `focus`, `subscribe` and `destroy`. Native input, composition, paste, navigation, validation and form reset are handled without Vue.

`mountEmailInput({input,domains,...})` supports a plain email editor with native datalist suggestions. Combined mode takes an unnamed text editor, an unnamed domain select and a named canonical hidden field belonging to the same form. In combined mode the binding owns the select's option children while mounted and restores the original children on teardown. Accessible labels and surrounding visual markup belong to the caller. Values remain in the DOM on destroy; owned listeners, generated datalist, attributes and custom validity are restored. The plain native datalist is not the custom Vue suggestion popup. Phone and Password DOM bindings remain separate follow-up work.
