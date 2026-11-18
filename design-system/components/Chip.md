# Chip

A small label for a category or a status: Sports, MBA1 core, Sold, Waitlist.

**Use** for categories and states, not for actions. A chip is never clickable; filters use `Tabs` or buttons.

**The consumer provides:** a short label of one to three words and a variant.

| Variant | Class | Labels |
|---|---|---|
| Event category | `gso-chip--academic`, `--social`, `--sports`, `--career` | Academic, Social, Sports, Career |
| Positive | `gso-chip--success` | Going, Open, 2 of 4 seats left |
| Informational | `gso-chip--info` | Waitlist #3, Core |
| Problem | `gso-chip--danger` | Cancelled |
| Neutral | `gso-chip--muted` | Sold, Closed, Elective |

- Category chips have a dot; add `gso-chip--plain` to drop it for status chips.
- The label carries the meaning; the color only helps scanning.
- Chips are pills: the text color tints a 9% fill and a 32% border, and the dot carries a soft halo. Never set a chip's background by hand.
