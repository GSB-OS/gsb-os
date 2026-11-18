# PageHeader

The top of each page: an optional eyebrow, the page title (the one `heading-1`), an optional one-line lede, and the page's main actions.

**Use** on every page, directly under `SiteHeader` inside `gso-container`.

**The consumer provides:** the title, an optional eyebrow (two or three words in capitals, such as the course code area or the quarter), an optional lede of one sentence, and up to two action buttons with the primary one last.

- The title matches the nav label or names the item: "Course catalog", "Negotiations", "My rides".
- Spacing: `space-7` above (phones) and `space-5` below come from `gso-pagehead`. Don't add margins.
- The title is `font-display` at `text-3xl`, weight 750, with `tracking-tight`. The eyebrow is `font-mono` in `accent`, after a short accent rule. The lede is `text-lg` in `ink-muted`.
- From `bp-md` the space above grows to `space-8`.
