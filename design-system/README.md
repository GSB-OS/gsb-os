# GSB OS design system

The shared look, writing style and components for every GSB OS module. Read this before building any page.

**Files in this folder**

| File | What |
|---|---|
| `README.md` | The brand book: rules for brand, logos, color, type, layout, depth, motion and states (this file) |
| `voice-and-writing.md` | The writing guide: voice, tone, words we use, copy patterns and formats |
| `tokens.json` | Every design token (colors for light and dark, type, spacing, radius, shadow, gradient, motion, layout). The source of truth. |
| `tokens.css` | The same tokens as CSS custom properties, plus type-style classes. Generated from `tokens.json` by `python3 scripts/design-tokens.py`, which also checks contrast. |
| `components.css` | The `gso-` component classes (header, buttons, fields, cards, chips, rating, alerts, empty state, tabs, page header, footer, date block, meter) and the page backdrop |
| `components/*.md` | Guidelines for each component: when to use it, what you provide, do's and don'ts |
| `logos/` | Official GSB and Stanford logos, plus `logos/README.md` on where each file comes from |

The live, browsable version with previews of every component is the [GSB OS Design System artifact](https://claude.ai/artifact/Sgqur8UXH8xhWPA1gwKP4D) (ask Bruno for access). It still shows version 1 until it is republished.

GSB OS is a student-built website for Stanford MBA students: a home dashboard plus Announcements, Academics, Events, Marketplace and Rideshare. Every module uses this system so the five parts read as one product.

## Direction (version 2)

Calm, precise and quietly alive: a modern product that feels high-end and a little futuristic, while staying unmistakably Stanford.

- **Minimal.** One canvas, raised white (or near-black) surfaces, hairline borders, generous space. Nothing decorative competes with content.
- **Precise type.** One sans family, set tight and bold for headings. A monospace for codes and data labels gives the "operating system" feel.
- **Depth, not lines.** Surfaces are separated by soft layered shadows and a hairline border, with rounded corners.
- **Dynamic, never noisy.** Things respond to you: cards lift and catch a spotlight under the pointer, buttons glow and press, bars grow in, content rises into place. The page backdrop has a slow cardinal glow. Everything stops under reduced motion.
- **Stanford red, used sparingly.** Cardinal is the brand hairline, the accent and the primary button. It is never a background for the page.

## Brand position: Stanford look, student project

- Use Stanford's colors (Cardinal, Digital red and the accent palette for categories) and Stanford's sans typeface, Source Sans 3.
- The team decided to use the official Stanford GSB logo, and the Stanford wordmark where it helps. Use the official files only, exactly as supplied (see Logos below).
- The product name "GSB OS" is set in live type with `gso-wordmark` ("Split": heavy "GSB", a thin `accent` rule, light widely spaced "OS", plain live type). It has no logo file of its own and is never drawn to look like a Stanford mark.
- Every page still ends with the `SiteFooter` disclaimer saying the site is a student project. Using the logos doesn't make the site an official Stanford site, and the footer keeps that clear.
- Don't copy photos from Stanford or GSB websites. Use photos students upload, or none.

## Logos

The files are in `logos/`. `logos/README.md` lists where each came from and which files still need to be downloaded.

| File | Use |
|---|---|
| `gsb-logo.svg` | The Stanford Graduate School of Business logo (Cardinal and Stanford Black). Header and sign-in page, in light mode only. |
| `stanford-wordmark-*.png` | The Stanford University wordmark in Cardinal, white and black, from Stanford's SUNet-only logo downloads. Use the PNG on the site; the matching `.eps` files are the print/vector masters. |

Follow Stanford's identity rules for its marks:
- Use the files exactly as downloaded. Don't recolor, stretch, crop, outline, add effects (no glow, blur, gradient or shadow), rebuild the logo in a font, or combine it with other graphics.
- Logo colors are Cardinal red, white or black only. Never put a logo on Digital red (`action`) or a gradient, and never color it Digital red.
- Use the Cardinal or full-color version on light grounds and the white version on dark grounds or `cardinal` fills. The GSB logo has dark text, so in dark mode use the reversed (white) version from the official download, or hide it. Until we have that file, it is hidden in dark mode.
- The glass header is a light ground in light mode (`surface-glass` is 72% white over the canvas), so the full-color GSB logo is allowed there.
- Clear space around a logo is at least the x-height of "Stanford" at that size. No text or graphics inside that space.
- Minimum height: 24px for the GSB logo on screen.
- Use current logos only, never vintage marks or the university seal.

## Voice and copy

We are classmates talking to classmates: plain, brief, warm, specific and honest. The full writing guide is [`voice-and-writing.md`](voice-and-writing.md). The short version:

- Use sentence case everywhere: "Post review", "My rides".
- Buttons say exactly what happens. Errors say how to fix it.
- No exclamation marks, no emoji.

## Color

- **Canvas and surfaces.** The page is `surface` (warm off-white in light, near-black in dark). Cards, panels, inputs and menus are `surface-raised` (pure white, or a lifted graphite). Wells such as tracks, filter rows and hover fills are `surface-sunken`. The sticky header is `surface-glass` behind a blur.
- **Text.** `ink` for content, `ink-muted` for meta and help, `ink-subtle` for timestamps and counts only. All three hold 4.5:1 or better on `surface`, `surface-raised` and `surface-sunken` in both themes; `scripts/design-tokens.py` checks it.
- **Brand.** `cardinal` is the 2px `gradient-brand` hairline at the very top. `accent` is the brand color on surfaces: eyebrows, the active-nav bar, icon discs, today markers. `action` (Digital red) and `gradient-action` are for primary buttons only, with `on-action` text. Use one primary button per view.
- **Links.** `link` (a deep Stanford blue in light, a soft sky blue in dark) is for text links and nothing else. Links are always underlined.
- **Status.** `success`, `danger` and `info` are text-safe everywhere. `warning` and `rating` are for icons, bars and stars only, so warning text stays `ink`. Always pair a status color with a word or icon; color is never the only signal.
- **Event categories.** `cat-academic` (Sky), `cat-social` (Plum), `cat-sports` (Spirited), `cat-career` (Palo Alto), only on category chips and calendar dots, always with the category name.
- **Atmosphere.** `glow-1` (cardinal) and `glow-2` (cool blue) tint the page backdrop; `highlight` is the faint cardinal wash for the card spotlight, icon discs, accent chips and selection. They are tints, never text colors.
- Don't type hex values, `rgba()` or one-off sizes in module code. If something is missing, ask for a token.

## Typography

- **One family.** Source Sans 3 (`--font-sans`) is for everything, headings included. `--font-display` is the same family for headings; set it bold (650–750) with negative tracking. There is no serif: `--font-serif` remains only as an alias of the sans so older module CSS keeps working. Don't add Georgia, Times or any other serif.
- **Monospace for data.** Source Code Pro (`--font-mono`) is for eyebrows, table headers, property labels and other short data labels. Never set sentences or names in mono.
- **Scale.** `text-xs` 12, `text-sm` 14, `text-md` 16, `text-lg` 18, `text-xl` 22, `text-2xl` 28, `text-3xl` (fluid 32–44) and `text-display` (fluid 40–72). Use these tokens, not pixel sizes.
- **Styles.** `display` and `heading-1` use `tracking-tight`; `heading-2` uses `tracking-snug`; `heading-3` and card titles are 18px semibold. Body text is `body` (16/24). Keep long text, such as reviews, announcements and forms, within `reading-max` (720px).
- Each page has exactly one `heading-1` (the page title), set through `PageHeader`.
- `eyebrow` is mono, uppercase, `tracking-wide` and usually `accent`. Keep eyebrows to two or three words, such as MBA1 CORE or AUTUMN 2026. It is the only uppercase style besides mono data labels.
- Course codes use `course-code` or `gso-code` and never wrap. Set numbers that line up (prices, ratings, counts) with `font-variant-numeric: tabular-nums`.

## Layout and spacing

- Spacing uses a 4px-based scale (`space-1` … `space-9`: 4, 8, 12, 16, 24, 32, 48, 64, 96). Lay out groups with flex or grid `gap`, not margins on children.
- Content sits in `gso-container`: max width `container-max` (1200px), side gutter `space-4` on phones and `space-5` from `bp-md` up.
- Card grids (`gso-grid`) are 1 column on phones, 2 from `bp-sm` and 3 from `bp-lg` (`gso-grid--3`), with gap `space-4` on phones and `space-5` above.
- Page rhythm: `space-7` above the page title on phones and `space-8` from `bp-md`, `space-6` between sections, `space-8` above the footer.
- **Corners are soft.** `radius-xs` (6) for small marks, `radius-sm` (10) for inputs and small panels, `radius-md` (14) for cards, alerts and photos, `radius-lg` (20) for large panels and empty states, `radius-xl` (28) for hero panels, and `radius-full` for buttons, chips, tabs and badges.
- Every tappable thing is at least `tap-target` (44px) tall, or 36px in dense rows (`gso-btn--sm`, segmented tabs) with space around it. Every page must work at 375px wide with no sideways scrolling.

## Depth

- `shadow-1`: resting cards, panels, inputs and secondary buttons.
- `shadow-2`: the lifted state on hover.
- `shadow-overlay`: menus, popovers and dialogs.
- `shadow-glow`: the primary button on hover.
- In dark mode the shadows include a 1px inner highlight on the top edge, so raised surfaces read as lit glass rather than flat grey.
- Pair a shadow with the hairline `border`; never use a shadow alone, and never stack more than one of these tokens.

## Imagery

- Listing photos are 4:3 and event banners are 16:9, cropped with `object-fit: cover` and given `radius-md` corners (`radius-lg` for the large cover on a listing page).
- Images live in Vercel Blob, never in the database. Every image needs `alt` text; a listing photo's alt is the listing title.
- With no photo, show the category icon on `surface-sunken` with a faint `highlight` glow, never a stock image.

## Iconography

GSB OS uses **Lucide** (open source, ISC license). Use 18–20px icons in buttons and alerts and 16px inline, with a 1.75px stroke in buttons and 1.5px elsewhere, drawn in `currentColor`. Feature icons (home quick links, empty states) sit in a round `highlight` disc in `accent`. An icon always sits next to a text label; the exceptions are search, close, menu and the rating stars, which carry an `aria-label`. Don't use emoji as icons.

## Motion

Motion makes the interface feel responsive and alive. It is quick, it never blocks, and it never carries meaning on its own.

| Token | Value | Use |
|---|---|---|
| `duration-fast` | 140ms | Color, border and fill changes |
| `duration-base` | 240ms | Lift, press, shadow, nav underline, menus opening |
| `duration-slow` | 520ms | Page content rising in, bars and charts growing |
| `duration-ambient` | 40s | The backdrop glow drifting |
| `ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Anything arriving or reacting |
| `ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Anything moving between two places |

- **Entrance.** `main` has `gso-enter`: each top-level block rises 12px into place over `duration-slow`, lightly staggered. Entrances animate transform only, never opacity, so text is always at full contrast (and axe sees it correctly).
- **Hover and press.** Linked cards lift 3px and catch the pointer spotlight; primary buttons lift 1px and glow; every button presses to 97%. Rating stars grow slightly.
- **Data.** Bars, distributions and `gso-meter` fills grow from zero once on load.
- **Ambient.** The two backdrop glows drift over 40 seconds. Nothing else loops.
- **Reduced motion.** Under `prefers-reduced-motion: reduce`, every duration token becomes 0ms, so all of the above stops with no extra code. Always build motion from the tokens so this keeps working. Never add a looping or parallax effect outside the backdrop.

## States

- Keyboard focus is a solid 2px `focus-ring` (blue) with a 2px offset on every interactive element. Fields add a soft halo around it. On `cardinal` or `action` fills, use `on-cardinal`. Never remove focus outlines.
- Hover changes fill, border or shadow over `duration-fast`/`duration-base`.
- A disabled control is shown at 50% opacity, with no lift or glow, and a reason next to it ("Ride is full").
- Invalid inputs get a 2px `danger` border plus a `gso-error` message under the field that says how to fix it.

## Themes

Light and dark are equal citizens. Dark is near-black with graphite surfaces, brighter accent colors and lit-edge shadows. The dark theme comes for free when module code uses only tokens. Check every page in both themes, and at phone width, before opening a PR. `npm run test:e2e` runs axe (WCAG 2.2 AA) in desktop, dark and phone.

## Building with it (Next.js)

- The root layout loads `Source_Sans_3` and `Source_Code_Pro` with `next/font/google` and exposes them as `--font-sans` and `--font-mono`. `.gso-root` derives `--font-display` (and the legacy `--font-serif`) from `--font-sans`.
- The tokens are CSS custom properties (`var(--ink)`, `var(--space-4)`, `var(--duration-base)`). Component classes are prefixed `gso-` and come from `components.css`. Both live in the shared global stylesheet, which the foundation owner maintains.
- To change a token, edit `tokens.json` and run `python3 scripts/design-tokens.py`. The script regenerates `tokens.css` and fails if any text or control color drops below AA contrast.
- `PointerGlow` (in `components/layout/`) sets the spotlight position on linked cards; modules don't need to do anything for it.
- Modules compose these classes or wrap them in React components. Don't restyle a `gso-` class inside a module. If something is missing, propose it to the group.
