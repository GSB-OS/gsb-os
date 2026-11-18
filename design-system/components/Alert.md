# Alert

An inline message about the page or the last action: info, success, warning or error.

**Use** above the content it's about, such as the top of a form after a failed submit, or a course page after a review is posted. Field errors belong in `TextField`, not here.

**The consumer provides:** a variant, a short title, an optional one- or two-sentence body, and the matching Lucide icon (`info`, `circle-check`, `triangle-alert`, `circle-x`).

- Give error and success alerts `role="alert"` or `role="status"` so screen readers announce them.
- Titles say what happened ("Review posted"); bodies say what to do next.
- Alerts stay until the page changes. Don't auto-dismiss errors.
- The alert takes its tone (`info`, `success`, `warning`, `danger`) for the icon, the title, a 3px inset edge and a 6% tint of `surface-raised`. Body text stays `ink`; a warning title stays `ink` too.
