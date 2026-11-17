# Color contrast and type sizes

Checked for Checkpoint 2 against WCAG 2.2 AA. Ratios are computed from the hex values in `design-system/tokens.css` with the WCAG relative-luminance formula. The axe scans in `tests/e2e/` (`npm run test:e2e`) also check the contrast of the text each page actually renders, in light and dark mode.

## What the thresholds mean

| Threshold | Applies to |
|---|---|
| 4.5:1 | Body text under 18.66px bold or 24px regular (WCAG 1.4.3) |
| 3:1 | Large text (24px, or 18.66px bold and up), and the edges of controls, focus rings, icons and chart marks someone needs to see (WCAG 1.4.3 and 1.4.11) |

In the tables, "pass" is 4.5:1 or more, "large" is between 3:1 and 4.5:1 (fine for large text and UI parts only), and "fail" is under 3:1. In the UI table, "pass" is 3:1 or more.

## Summary

- Every text token the design system pairs with a background passes 4.5:1 in both themes: `ink`, `ink-muted`, `ink-subtle`, `link`, `accent`, `danger`, `success` and `info` on `surface`, `surface-raised` and `surface-sunken`, and `on-action` and `on-cardinal` on `action`, `action-hover` and `cardinal`.
- The tightest text pairs are dark `accent` on `surface-raised` (4.50), dark `ink-subtle` on `surface-raised` (4.66) and light `ink-subtle` on `surface-sunken` (4.77). They pass, with little room, so don't darken those surfaces or lighten those inks without checking again.
- Dark `on-action` on `action` is 4.81. It passes, and it's the one button fill to recheck if `action` changes.
- `warning` and `rating` in light mode are 3.74 on white and 3.40 on `surface-sunken`. They pass 3:1, which is enough for icons, stars and bars, and they fail 4.5:1 for text. The README already says `warning` is for icons only. Keep `rating` off text too.
- `rating-empty` fails 3:1 in both themes (1.82 light, 1.91 dark on `surface-raised`). Empty stars are graphics. They don't strictly fail WCAG today, because every rating also shows its number as text, but the stars alone don't show the score to someone with low vision. A proposal is below.
- `border` (#D5D5D4 light, #43423E dark) is 1.3 to 1.7 against the surfaces. That's fine for card edges, which are decoration. Inputs, secondary buttons and the selected tab use `border-strong`, which passes 3:1 everywhere.
- Text tokens on `action`, `action-hover` or `cardinal` fills (other than `on-action` and `on-cardinal`) fail. The design system never pairs them, and no page in the axe scans does.


### Light theme, text tokens

| Text token | `surface` | `surface-raised` | `surface-sunken` | `action` | `action-hover` | `cardinal` |
|---|---:|---:|---:|---:|---:|---:|
| `ink` #2E2D29 | 13.78 pass | 13.78 pass | 12.53 pass | 1.90 fail | 1.28 fail | 1.47 fail |
| `ink-muted` #53565A | 7.38 pass | 7.38 pass | 6.71 pass | 1.02 fail | 1.46 fail | 1.27 fail |
| `ink-subtle` #6D6C69 | 5.25 pass | 5.25 pass | 4.77 pass | 1.38 fail | 2.05 fail | 1.79 fail |
| `link` #006CB8 | 5.47 pass | 5.47 pass | 4.98 pass | 1.33 fail | 1.97 fail | 1.72 fail |
| `link-hover` #00548F | 7.88 pass | 7.88 pass | 7.17 pass | 1.09 fail | 1.37 fail | 1.19 fail |
| `accent` #8C1515 | 9.40 pass | 9.40 pass | 8.55 pass | 1.30 fail | 1.15 fail | 1.00 fail |
| `on-action` #FFFFFF | 1.00 fail | 1.00 fail | 1.10 fail | 7.26 pass | 10.77 pass | 9.40 pass |
| `on-cardinal` #FFFFFF | 1.00 fail | 1.00 fail | 1.10 fail | 7.26 pass | 10.77 pass | 9.40 pass |
| `danger` #B1040E | 7.26 pass | 7.26 pass | 6.60 pass | 1.00 fail | 1.48 fail | 1.30 fail |
| `success` #006F54 | 6.17 pass | 6.17 pass | 5.61 pass | 1.18 fail | 1.75 fail | 1.52 fail |
| `warning` #D1660F | 3.74 large | 3.74 large | 3.40 large | 1.94 fail | 2.88 fail | 2.52 fail |
| `info` #006B81 | 6.14 pass | 6.14 pass | 5.58 pass | 1.18 fail | 1.75 fail | 1.53 fail |
| `rating` #D1660F | 3.74 large | 3.74 large | 3.40 large | 1.94 fail | 2.88 fail | 2.52 fail |

### Light theme, UI and graphics tokens (3:1)

| Token | `surface` | `surface-raised` | `surface-sunken` |
|---|---:|---:|---:|
| `border-strong` #767674 | 4.55 pass | 4.55 pass | 4.14 pass |
| `focus-ring` #2E2D29 | 13.78 pass | 13.78 pass | 12.53 pass |
| `rating-empty` #C0C0BF | 1.82 fail | 1.82 fail | 1.66 fail |
| `cat-academic` #016895 | 6.15 pass | 6.15 pass | 5.59 pass |
| `cat-social` #620059 | 12.62 pass | 12.62 pass | 11.48 pass |
| `cat-sports` #C74632 | 4.83 pass | 4.83 pass | 4.39 pass |
| `cat-career` #175E54 | 7.59 pass | 7.59 pass | 6.90 pass |

### Dark theme, text tokens

| Text token | `surface` | `surface-raised` | `surface-sunken` | `action` | `action-hover` | `cardinal` |
|---|---:|---:|---:|---:|---:|---:|
| `ink` #F4F4F4 | 15.65 pass | 12.53 pass | 14.29 pass | 4.37 large | 6.60 pass | 8.55 pass |
| `ink-muted` #ABABA9 | 7.48 pass | 5.99 pass | 6.83 pass | 2.09 fail | 3.16 large | 4.09 large |
| `ink-subtle` #979694 | 5.82 pass | 4.66 pass | 5.32 pass | 1.63 fail | 2.46 fail | 3.18 large |
| `link` #6FC3FF | 8.95 pass | 7.17 pass | 8.18 pass | 2.50 fail | 3.78 large | 4.89 pass |
| `link-hover` #6FC3FF | 8.95 pass | 7.17 pass | 8.18 pass | 2.50 fail | 3.78 large | 4.89 pass |
| `accent` #E86C7A | 5.62 pass | 4.50 pass | 5.13 pass | 1.57 fail | 2.37 fail | 3.07 large |
| `on-action` #FFFFFF | 17.21 pass | 13.78 pass | 15.72 pass | 4.81 pass | 7.26 pass | 9.40 pass |
| `on-cardinal` #FFFFFF | 17.21 pass | 13.78 pass | 15.72 pass | 4.81 pass | 7.26 pass | 9.40 pass |
| `danger` #F4795B | 6.34 pass | 5.08 pass | 5.79 pass | 1.77 fail | 2.67 fail | 3.46 large |
| `success` #1AECBA | 11.27 pass | 9.03 pass | 10.29 pass | 3.15 large | 4.75 pass | 6.16 pass |
| `warning` #F9A44A | 8.55 pass | 6.85 pass | 7.81 pass | 2.39 fail | 3.61 large | 4.67 pass |
| `info` #59B3A9 | 6.92 pass | 5.54 pass | 6.32 pass | 1.93 fail | 2.92 fail | 3.78 large |
| `rating` #F9A44A | 8.55 pass | 6.85 pass | 7.81 pass | 2.39 fail | 3.61 large | 4.67 pass |

### Dark theme, UI and graphics tokens (3:1)

| Token | `surface` | `surface-raised` | `surface-sunken` |
|---|---:|---:|---:|
| `border-strong` #979694 | 5.82 pass | 4.66 pass | 5.32 pass |
| `focus-ring` #F4F4F4 | 15.65 pass | 12.53 pass | 14.29 pass |
| `rating-empty` #585754 | 2.38 fail | 1.91 fail | 2.17 fail |
| `cat-academic` #67AFD2 | 7.08 pass | 5.67 pass | 6.47 pass |
| `cat-social` #C69BC5 | 7.29 pass | 5.84 pass | 6.66 pass |
| `cat-sports` #F4795B | 6.34 pass | 5.08 pass | 5.79 pass |
| `cat-career` #59B3A9 | 6.92 pass | 5.54 pass | 6.32 pass |

## Type sizes below 14px

The design system's smallest size is 12px (`caption`, `eyebrow`, chips). WCAG sets no minimum size, but text below 14px is hard to read at phone width, so it should stay short and secondary. These are all the sizes under 14px in the app's CSS, as of this pass.

| Where | Size | What it is | Note |
|---|---|---|---|
| `design-system/tokens.css` `.caption` | 12px | Captions | Events calendar times use it |
| `design-system/tokens.css` `.eyebrow`, `components.css` `.gso-pagehead__eyebrow` | 12px, bold, capitals | Eyebrow above page titles | Two or three words only, per the README |
| `design-system/components.css` `.gso-chip` | 12px, semibold | Chips | Short labels |
| `components/marketplace/marketplace.module.css` `.thumbCaption` | 12px | "Cover photo" under form thumbnails | Fine |
| `app/academics/academics.css` `.tiny` | 12px | Notes in the planner and on course pages | Some carry real information, such as "Needs 4 units" under each graduation rule. Consider 14px. |
| `app/academics/academics.css` `.dim`, `.prop__name`, `.prop__src`, `.prop__why`, `.dist__axis`, `.theme__weight`, `.table th`, `.week__dayname`, `.badge-live`, `.badge-placeholder` | 12px | Chart labels, tile labels and sources, table headers | Fine for labels. `.prop__why` holds full sentences and could move to 14px. |
| `app/academics/academics.css` `.plan-flag` | was 13px, now 14px | Planner warnings and errors | Raised in this pass: problems with a plan are body text |
| `app/academics/academics.css` `.week__hours`, `.week__block` | was 11px, now 12px | Week view hour labels and class blocks | Raised in this pass to the design system's smallest size |

Every page was also checked at 375px wide in light and dark mode (the `phone` and `dark` Playwright projects). Text reflows without sideways scrolling on every route.

## Proposed token changes

These are shared design-system changes, so they need the group chat first. Nothing in `tokens.css` was changed in this pass.

| Token | Theme | Now | Proposed | Result |
|---|---|---|---|---|
| `rating-empty` | Light | #C0C0BF (1.82 on white) | #8A8A87 | 3.46 on `surface`, 3.15 on `surface-sunken` |
| `rating-empty` | Dark | #585754 (1.91 on `surface-raised`) | #7A7975 | 3.95 on `surface`, 3.16 on `surface-raised`, 3.61 on `surface-sunken` |

If the group would rather keep the lighter empty stars, the alternative is a rule in `Rating.md` that a star rating always shows its number next to it, which every current use already does.

No text token needs to change. If someone needs orange text later (for example a "Due soon" label), add a separate `warning-text` token, such as #A8530C (5.37 on white, 4.89 on `surface-sunken`), and keep `warning` for icons.

## How to check again

Run the contrast numbers by pasting a token pair into any WCAG contrast checker, or run `npm run test:e2e`, which fails on any `color-contrast` violation axe finds on a rendered page.
