# SiteHeader

The cardinal identity band and the site header that sit at the top of every page.

**Use** once per page, from the shared layout. Modules never render their own header.

**The consumer provides:** the current section, marked with `aria-current="page"` on its nav link, and the signed-in student's account menu at the end of the header.

- Structure: `gso-band` (8px of `cardinal`, no text), then `header.gso-header` holding a `gso-container gso-header__inner` with the brand link to Home (`a.gso-brand`: the GSB logo image, then the `gso-wordmark` product name), `nav.gso-nav` and `gso-header__end`.
- Nav order is fixed: Home, Announcements, Academics, Events, Marketplace, Rideshare. Labels are the module names, in sentence case.
- Below `bp-md`, the nav hides and a ghost icon button with `aria-label="Open menu"` (`gso-menu-btn`) opens the same links in a full-width panel.
- The GSB logo is `logos/gsb-logo.svg` at 32px tall with `alt="Stanford Graduate School of Business"`, followed by a 1px `border` divider and "GSB OS" in `gso-wordmark`. Below `bp-sm`, hide the logo and keep the product name.
