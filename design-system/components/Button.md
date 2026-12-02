# Button

Buttons start an action: post, join, sign up, save or delete.

**Use** a `<button>` for actions and an `<a class="gso-btn">` only when the button goes to another page. The label is a verb phrase in sentence case: "Post review", "Join ride", "Mark as sold".

**The consumer provides:** the label, an optional 20px Lucide icon before it, and `disabled` with a visible reason nearby.

| Variant | Class | When |
|---|---|---|
| Primary | `gso-btn--primary` | The one main action in a view: "Post review", "Create listing". At most one per view. |
| Secondary | `gso-btn--secondary` | Other actions: "Cancel", "Edit", "Add photo". |
| Ghost | `gso-btn--ghost` | Low-emphasis actions in toolbars, menus and the header. |
| Danger | `gso-btn--danger` | Destructive actions: "Delete listing", "Leave ride". Ask to confirm on the page itself. |

- Add `gso-btn--sm` (36px tall) only in dense rows, such as a card footer. The tap target then comes from the row's padding.
- Buttons are pills (`radius-full`). Primary fills with `gradient-action` and glows (`shadow-glow`) on hover; secondary lifts 1px with `shadow-2`. Every button presses in to 97% while held. All of this runs on the motion tokens, so it stops under reduced motion.
- Add `gso-btn--icon` for icon-only buttons, which need an `aria-label`.
- While an action is in progress, keep the label and set `aria-disabled="true"` ("Posting…"). Don't show a spinner on its own.
