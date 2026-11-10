# GSB OS design system

The shared look, writing style and components for every GSB OS module. Read this before building any page.

**Files in this folder**

| File | What |
|---|---|
| `README.md` | The brand book: rules for brand, logos, voice, color, type, layout and states (this file) |
| `tokens.json` | Every design token (colors for light and dark, type, spacing, radius, layout). The source of truth. |
| `tokens.css` | The same tokens as CSS custom properties, plus type-style classes. Generated from `tokens.json`. |
| `components.css` | The `gso-` component classes (header, buttons, fields, cards, chips, rating, alerts, empty state, tabs, page header, footer) |
| `components/*.md` | Guidelines for each component: when to use it, what you provide, do's and don'ts |
| `logos/` | Official GSB and Stanford logos, plus `logos/README.md` on where each file comes from |

The live, browsable version with previews of every component is the [GSB OS Design System artifact](https://claude.ai/artifact/Sgqur8UXH8xhWPA1gwKP4D) (ask Bruno for access).

GSB OS is a student-built website for Stanford MBA students: a home dashboard plus Announcements, Academics, Events, Marketplace and Rideshare. It should feel recognizably Stanford (Cardinal red, Source Sans and Source Serif, lots of white space) while being clearly a student project, not an official Stanford or GSB site. Every module uses this system so the five parts read as one product.

## Brand position: Stanford look, student project

- Use Stanford's published colors and typefaces, from the Stanford Identity Guide (identity.stanford.edu).
- The team decided to use the official Stanford GSB logo, and the Stanford wordmark where it helps. Use the official files only, exactly as supplied (see Logos below).
- The product name "GSB OS" is set in live type with the `gso-wordmark` class (Source Serif 4, 600, `accent`). It has no logo file of its own.
- Every page still ends with the `SiteFooter` disclaimer saying the site is a student project. Using the logos doesn't make the site an official Stanford site, and the footer keeps that clear.
- Don't copy photos from Stanford or GSB websites. Use photos students upload, or none.

## Logos

The files are in `logos/`. `logos/README.md` lists where each came from and which files still need to be downloaded.

| File | Use |
|---|---|
| `gsb-logo.svg` | The Stanford Graduate School of Business logo (Cardinal and Stanford Black). Header and sign-in page, on white or `surface-sunken` only. |
| `stanford-wordmark-*.svg` | The Stanford University wordmark in Cardinal, white and black, from Stanford's SUNet-only logo downloads. |

Follow Stanford's identity rules for its marks:
- Use the files exactly as downloaded. Don't recolor, stretch, crop, outline, add effects, rebuild the logo in a font, or combine it with other graphics.
- Logo colors are Cardinal red, white or black only. Never put a logo on Digital red (`action`) and never color it Digital red.
- Use the Cardinal or full-color version on light grounds and the white version on dark grounds or `cardinal` fills. The GSB logo has dark text, so in dark mode use the reversed (white) version from the official download, or hide it.
- Clear space around a logo is at least the x-height of "Stanford" at that size. No text or graphics inside that space.
- Minimum height: 24px for the GSB logo on screen.
- Use current logos only, never vintage marks or the university seal.

## Voice and copy

We are classmates talking to classmates: plain, warm, brief.

- Use sentence case everywhere, buttons and page titles included: "Post review", "Mark as sold", "My rides". Never Title Case or ALL CAPS, except in the `eyebrow` style.
- Address the reader as "you". Name things the way students do: "bidding", "MBA1", "core", "elective", "Tahoe trip".
- Buttons say exactly what happens: "Join ride", "Leave waitlist", "Delete listing". Don't use "Submit" or "OK".
- Errors say what went wrong and how to fix it, with no apology: "Use your @stanford.edu email address." "Rating must be between 1 and 5 stars."
- Empty states say what will appear and give the first action: "No reviews yet. Took this course? Be the first to review it."
- Don't use exclamation marks or emoji in the interface.
- Confirm actions with a past-tense word: "Review posted", "Listing marked as sold".

### Formats

| Thing | Write it as | Not |
|---|---|---|
| Quarter | Autumn 2026, Winter 2027 | Fall 2026, AU26 |
| Class year | MBA1, MBA2, Class of 2027 | first-years |
| Course code | STRAMGT 209 (`course-code` style); URL slug `stramgt-209` | Stramgt209 |
| Date | Thu, Nov 12 | 11/12/2026 |
| Date and time | Thu, Nov 12 · 6:00 pm | 18:00 |
| Time range | 6:00–8:00 pm | 6pm - 8pm |
| Relative time | 2 h ago, yesterday; after 7 days show the date | |
| Price | $40, $1,200, Free | $40.00 |
| Rating | 4.3 (27 reviews); none yet: "No ratings yet" | 4.33/5 |
| Capacity | 32 / 40 going · 5 on waitlist | |
| Seats | 2 of 4 seats left | |
| People in public lists | First name and last initial: Bruno T. | full email |

Show all times in Pacific time. Don't print a time zone unless the event is off-campus in another zone.

## Color

- The page is white with `ink` text, as Stanford's guide asks. White space is part of the design; don't fill it.
- `cardinal` appears in exactly two places: the band at the top of every page (`gso-band`) and large brand fills. On cardinal, use `on-cardinal` for text.
- Use `accent` for the `gso-wordmark` product name and the active-nav underline.
- `action` (Stanford Digital red) is for interactive red: primary buttons. Text on it is `on-action`. Use one primary button per view, for the main action.
- `link` (Stanford Digital blue) is for text links and nothing else.
- Text colors: `ink` for content, `ink-muted` for meta and help, `ink-subtle` for timestamps and counts only. All three hold 4.5:1 or better on `surface`, `surface-raised` and `surface-sunken` in both themes.
- Status colors: `success`, `danger` and `info` are text-safe everywhere. `warning` is for icons only, so warning text stays `ink`. Always pair a status color with a word or icon; color is never the only signal.
- Event categories: `cat-academic` (Sky), `cat-social` (Plum), `cat-sports` (Spirited), `cat-career` (Palo Alto). Use them only on category chips and calendar dots, always with the category name. Stanford's accent colors are not meant to dominate a page.
- Don't type hex values in module code. If a color is missing, ask for a token.

## Typography

- Use two Stanford typefaces from Google Fonts. **Source Serif 4** (`--font-serif`, weight 600) is for `display`, `heading-1` and `heading-2`. **Source Sans 3** (`--font-sans`) is for everything else.
- Each page has exactly one `heading-1` (the page title), set through `PageHeader`. Sections use `heading-2`; card titles use `heading-3`.
- Body text is `body` (16/24). Keep long text, such as reviews, announcements and forms, within `reading-max` (720px).
- Course codes always use `course-code` and never wrap. Set numbers that line up in columns (prices, ratings, counts) with `font-variant-numeric: tabular-nums`.
- `eyebrow` is the only uppercase style. Keep eyebrows to two or three words, such as MBA1 CORE or AUTUMN 2026.

## Layout and spacing

- Spacing uses a 4px scale (`space-1` … `space-8`). Lay out groups with flex or grid `gap`, not margins on children.
- Content sits in `gso-container`: max width `container-max` (1200px), side gutter `space-4` on phones and `space-5` from `bp-md` up.
- Card grids (`gso-grid`) are 1 column on phones, 2 from `bp-sm` and 3 from `bp-lg` (`gso-grid--3`), with gap `space-5`.
- Page rhythm: `space-7` above the page title, `space-6` between sections, `space-8` above the footer.
- Corners are nearly square, in keeping with Stanford's style. Use `radius-sm` (2px) for inputs and chips and `radius-md` (4px) for buttons, cards and photos. `radius-full` is for count badges only.
- Cards are set apart by a `border`, not a shadow. `shadow-overlay` is only for menus, popovers and dialogs.
- Every tappable thing is at least `tap-target` (44px) tall. Every page must work at 375px wide with no sideways scrolling.

## Imagery

- Listing photos are 4:3 and event banners are 16:9, cropped with `object-fit: cover` and given `radius-md` corners.
- Images live in Vercel Blob, never in the database. Every image needs `alt` text; a listing photo's alt is the listing title.

## Iconography

Stanford's guide gives no icon set for product UI, so GSB OS uses **Lucide** (open source, ISC license). Use 20px icons in buttons and alerts and 16px inline, with a 1.5px stroke, drawn in `currentColor` so they take the text color. An icon always sits next to a text label. The exceptions are search, close, menu and the rating stars, which carry an `aria-label`. Don't use emoji as icons.

## States and motion

- Keyboard focus is a solid 2px `focus-ring` with a 2px offset on every interactive element. On `cardinal` or `action` fills, use `on-cardinal`. Never remove focus outlines.
- Hover changes the fill or border color within 150ms ease-out. Nothing animates on page load. Respect `prefers-reduced-motion`.
- A disabled control is shown at 50% opacity with a reason next to it ("Ride is full").
- Invalid inputs get a 2px `danger` border plus a `gso-error` message under the field that says how to fix it.

## Themes

Light is the main theme and must be right on every page. The dark theme comes for free when module code uses only tokens. Check your page in dark mode before opening a PR.

## Building with it (Next.js)

- Load the fonts with `next/font/google` (`Source_Sans_3`, `Source_Serif_4`) and expose them as `--font-sans` and `--font-serif`.
- The tokens are CSS custom properties (`var(--ink)`, `var(--space-4)`). Component classes are prefixed `gso-` and come from `components/bundle.css`. Both live in the shared global stylesheet, which the foundation owner maintains.
- Modules compose these classes or wrap them in React components. Don't restyle a `gso-` class inside a module. If something is missing, propose it to the group.
