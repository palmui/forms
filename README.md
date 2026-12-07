# Palm UI Forms

Independent TypeScript value algorithms and native form bindings. No Vue or React imports. Use @palmui/tokens and @palmui/styles for styling.

The first extraction contains exact decimal step arithmetic, numeric draft parsing, localized currency formatting and parsing, UTF-16 limits, email syntax/domain helpers and libphonenumber-based phone formatting. Subpath imports allow consumers to avoid loading unrelated phone metadata. The number controller owns a stable immutable snapshot, edits, commit, reset, step, validity and authoritative setValue; mountNumberInput binds a caller-owned text input. A framework renderer can instead use the headless contract. This is the initial vertical slice, not yet the complete Input/Currency/Email/Phone/OTP component suite. The existing gallery's Vue adapters will progressively use these same algorithms.

Run npm test after installing a pinned @palmui/core archive; CI builds and verifies the independent package. npm publication is pending.
