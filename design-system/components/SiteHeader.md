# SiteHeader

The brand hairline and the glass site header that stay at the top of every page.

**Use** once per page, from the shared layout. Modules never render their own header.

**The consumer provides:** the current section, marked with `aria-current="page"` on its nav link, and the signed-in student's account menu at the end of the header.

- Structure: `gso-band` (a 2px `gradient-brand` hairline, no text), then `header.gso-header` holding a `gso-container gso-header__inner` with the brand link to Home (`a.gso-brand`: the GSB logo image, then the `gso-wordmark` product name), `nav.gso-nav` and `gso-header__end`.
- The header is sticky. It sits on `surface-glass` behind an 18px backdrop blur, with a hairline `border` under it.
- The wordmark is plain live type, "Split": "GSB" in `font-display` 850 with tight tracking, a 2px `accent` rule (`gso-wordmark__rule`, `aria-hidden`), then "OS" at weight 300 with wide tracking (`gso-wordmark__os`), all in `ink`. Keep the real space before "OS" so its name reads "GSB OS". No pill, badge or effect. It is not a logo and never replaces the GSB logo.
- Nav links are pills that fill with `surface-sunken` on hover. The current page gets `ink` text and a short 2px `accent` bar under the label that grows in.
- Nav order is fixed: Home, Announcements, Academics, Events, Marketplace, Rideshare. Labels are the module names, in sentence case.
- Below `bp-lg` (992px), the nav hides and a ghost icon button with `aria-label="Open menu"` (`gso-menu-btn`) opens the same links in a full-width panel. The six links need about 900px next to the brand and account menu, so half-screen windows (768–991px) get the menu too.
- Because the sticky header covers the top of the viewport, the page sets `scroll-padding-top: calc(var(--header-height) + var(--space-4))` on `<html>`, so the skip link and in-page anchors (`#remove`) land below it. Panels that open from the header (the menu panel, the account menu) get a `max-height` and scroll inside, since they don't scroll with the page.
- The GSB logo is `logos/gsb-logo.svg` at 30px tall with `alt="Stanford Graduate School of Business"`, followed by a 1px `border` divider and "GSB OS" in `gso-wordmark`. Below `bp-sm`, hide the logo and keep the product name.
