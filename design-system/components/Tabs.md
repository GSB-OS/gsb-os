# Tabs

A segmented control that switches between views of the same content: Month or Week, Going or Waitlisted, Active or Sold.

**Use** for two to four views of one list. Don't use it for site navigation; that's `SiteHeader`.

**The consumer provides:** the options and the selected one. With buttons, use `role="tablist"`, `role="tab"` and `aria-selected`. With links that change the URL (`?view=week`), use `aria-current="page"`.

- Labels are one or two words, in sentence case.
- The track is a `surface-sunken` pill; the selected option is a raised `surface-raised` pill with `shadow-1`. Buttons that toggle use `aria-pressed="true"` for the same look.
- Keep the selected view in the URL so it survives a reload and can be shared.
