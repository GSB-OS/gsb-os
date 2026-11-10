# Card

A bordered box that sums up one item (a course, listing, event or ride) in a grid, linking to its page.

**Use** inside `gso-grid` (or `gso-grid gso-grid--3`). Make the whole card an `<a class="gso-card">` when it opens one page. If it holds its own buttons, use a `<div>` and link the title instead.

**The consumer provides:** a title (`gso-card__title`, `heading-3`), one or two meta lines (`gso-card__meta`), and optionally a 4:3 photo (`gso-card__media`) and a footer (`gso-card__footer`) for chips, rating or price.

Module patterns (keep the order of parts the same everywhere):

| Module | Top | Title | Meta | Footer |
|---|---|---|---|---|
| Academics | course code (`gso-code`) | course title | professors · quarter | rating, core/elective chip |
| Marketplace | photo | listing title | category · seller first name | `gso-price`, Sold chip |
| Events | category chip | event title | date and time · place | capacity |
| Rideshare | destination | "SFO airport" | date and time · driver | seats left |

- Cards in a row have the same parts in the same places. If an item has no photo, the media box shows `surface-sunken`, not a stock image.
- Use a `border`, never a shadow or a colored side stripe.
