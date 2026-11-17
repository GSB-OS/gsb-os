# Importer test fixtures

Small saved responses so the importer tests never touch the network.

| File | What it is |
|---|---|
| `localist-departments.json` | 10 departments from `events.stanford.edu/api/2/departments` (Nov 13, 2026), trimmed to id, name, urlname, url |
| `localist-events-page1.json`, `-page2.json` | 6 real events from `/api/2/events?start=2026-11-13&days=30` (fields trimmed, long descriptions cut), split over two pages, plus 4 synthetic ones on page 2 (ids 9000xx): private, rejected, a two-occurrence all-day event with a phone number and email in its description, and a canceled one |
| `gsb-listing.html` | `www.gsb.stanford.edu/events` (Nov 13, 2026), the event list only, images removed, through Jan 15, 2027 |
| `gsb-event-ramaphosa.html`, `gsb-event-econometrics.html` | Two real event pages (a timed one; a two-day one whose venue line is a street address), the article only |
| `gsb-event-ai-tax-policy.html` | A synthetic page in the same structure: an all-day "12:00am – 11:59pm" event, with a phone number in its summary |
| `robots-*.txt` | robots.txt of the three sites (events.stanford.edu is an excerpt) |
