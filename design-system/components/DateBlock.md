# DateBlock and Meter

Two small pieces that make lists of dated, limited things quick to scan.

## Date block (`gso-dateblock`)

A calendar-style tile: the month in mono capitals over the day of the month. (It showed the weekday at first; testers couldn't tell which month an event was in once the list went past this week. The weekday is in the meta line.)

**Use** at the start of an event card or an event row (Home, Events). Not for rides, whose day is already the section heading.

**The consumer provides:** `gso-dateblock__dow` (the month, "FEB"; the class keeps its first name) and `gso-dateblock__day` ("12"), in Pacific time. In the app, use `DateBlock` from `components/events/ui.tsx`.

- It is decorative: the full date is always written in the meta line, so the block gets `aria-hidden="true"`.

## Meter (`gso-meter`)

A thin bar showing how full something is: an event's sign-ups against its capacity.

**Use** under the written count ("3 / 40 going"), never instead of it. Only when there is a limit; an event with no capacity has no meter.

**The consumer provides:** `gso-meter__fill` with its width as a percentage, and a color through `currentColor` (events use their category color). In the app, use `CapacityMeter` from `components/events/ui.tsx`.

- `aria-hidden="true"`: the count in words carries the meaning.
- The fill grows in once on load over `duration-slow`, and stays still under reduced motion.
