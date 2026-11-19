# SiteHeader

The cardinal identity band and the site header that sit at the top of every page.

**Use** once per page, from the shared layout. Modules never render their own header.

**The consumer provides:** the current section, marked with `aria-current="page"` on its nav link, and the signed-in student's account menu at the end of the header.

- Structure: `gso-band` (8px of `cardinal`, no text), then `header.gso-header` holding a `gso-container gso-header__inner` with the brand link to Home (`a.gso-brand`: the GSB logo image, then the `gso-wordmark` product name), `nav.gso-nav` and `gso-header__end`.
- Nav order is fixed: Home, Announcements, Academics, Events, Marketplace, Rideshare. Labels are the module names, in sentence case.
- Below `bp-lg` (992px), the nav hides and a ghost icon button with `aria-label="Open menu"` (`gso-menu-btn`) opens the same links in a full-width panel. The six links need about 900px next to the brand and account menu, so half-screen windows (768–991px) get the menu too.
- The header is sticky: `gso-header` has `position: sticky; top: 0`, so the band scrolls away and the header stays at the top of the viewport. For sticky to hold, render `header.gso-header` as a direct child of `<body>`, not inside a wrapper that is only as tall as the header.
- Because the header covers the top of the viewport, the page sets `scroll-padding-top: calc(var(--header-height) + var(--space-4))` on `<html>`, so the skip link and in-page anchors (`#remove`) land below the header. Panels that open from the header (the menu panel, the account menu) get a `max-height` and scroll inside, since they don't scroll with the page.
- The header background is `surface` and the panels are `surface-raised`, both opaque in light and dark, so content scrolling under the header never shows through.
- The GSB logo is `logos/gsb-logo.svg` at 32px tall with `alt="Stanford Graduate School of Business"`, followed by a 1px `border` divider and "GSB OS" in `gso-wordmark`. Below `bp-sm`, hide the logo and keep the product name.
