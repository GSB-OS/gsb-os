# Card

A bordered box that sums up one item (a course, listing, event or ride) in a grid, linking to its page.

**Use** inside `gso-grid` (or `gso-grid gso-grid--3`). Make the whole card an `<a class="gso-card">` when it opens one page. If it holds its own buttons, use a `<div>` and link the title instead.

**The consumer provides:** a title (`gso-card__title`, `heading-3`), one or two meta lines (`gso-card__meta`), and optionally a 4:3 photo (`gso-card__media`) and a footer (`gso-card__footer`) for chips, rating or price.

Module patterns (keep the order of parts the same everywhere):

| Module | Top | Title | Meta | Footer |
|---|---|---|---|---|
| Academics | course code (`gso-code`) | course title | professors · quarter | rating, core/elective chip |
| Marketplace | photo | listing title | category · seller first name | `gso-price`, Sold chip |
| Events | date block (`gso-dateblock`) beside the category chip | event title | date and time · place | capacity, then a `gso-meter` in the category color |
| Rideshare | route line: "From …" with a hollow dot, joined to the title's accent dot | "To SFO airport" | date and time · driver | seats left, fare share |

- Cards in a row have the same parts in the same places. If an item has no photo, the media box shows `surface-sunken`, not a stock image.
- Cards are `surface-raised` with a hairline `border`, `radius-md` corners and `shadow-1`. Never add a colored side stripe.
- A linked card lifts 3px on hover, its shadow deepens to `shadow-2` and a soft `highlight` spotlight follows the pointer (set by `PointerGlow` in the shared layout). A card that holds its own buttons doesn't lift; add `gso-card--interactive` only when the whole card is one target.
- Padding is `--card-pad` (`space-5`). Photos in `gso-card__media` bleed to the card's edges and zoom slightly on hover.
