# TextField

A labeled input, select or textarea, with optional help text and an error message.

**Use** for every form field. Every field has a visible `gso-label`; placeholders are examples, never labels.

**The consumer provides:** the label, the input with matching `id` and `for`, optional help text, and the error message once validation fails.

- Structure: `div.gso-field` > `label.gso-label` > input (`gso-input`, `gso-select` or `gso-textarea`) > `p.gso-help` and/or `p.gso-error`.
- `gso-select` draws its own chevron, inset `space-4` from the right edge, with `--select-arrow-room` of padding so long options never run under it. A module that makes a select smaller keeps `padding-inline-end: var(--select-arrow-room)`. In high-contrast mode the browser's own arrow comes back.
- Link the help text and error to the input with `aria-describedby`. On error, set `aria-invalid="true"` on the input. The border turns 2px `danger`.
- Fields are `surface-raised` with a `border-strong` edge, `radius-sm` corners and `shadow-1`. On keyboard focus the border turns `focus-ring` and a soft halo appears, on top of the 2px focus outline.
- Validate on submit and on blur, not on each keystroke. Error text says how to fix it: "Write at least 20 characters."
- Mark optional fields "(optional)" with a `gso-optional` span. Don't put asterisks on required ones.
- Fields are full width, up to `reading-max`.
