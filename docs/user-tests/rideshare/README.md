# Rideshare user tests (checkpoint 2)

Every Rideshare feature gets a test with someone **outside our team**, and we
fix what it shows. One notes file per feature, in this folder, filled in by
whoever ran the test (a photo of handwritten notes is fine: save it next to
the file and link it).

| Feature | Notes file | Task given to the tester |
|---|---|---|
| Browse and join a ride | [`01-browse-and-join.md`](01-browse-and-join.md) | "You're flying out of SFO tomorrow morning. Find someone to share a ride with and get yourself a seat." |
| Post a ride | [`02-post-a-ride.md`](02-post-a-ride.md) | "Nobody's going your way yet. Offer a ride to Tahoe this Saturday for up to 4 people, about $120 for gas." |
| My rides, and leaving a ride | [`03-my-rides-and-leave.md`](03-my-rides-and-leave.md) | "Your plans changed. Find the ride you joined and give up your seat." |
| Close a ride (as the person who posted it) | [`04-close-a-ride.md`](04-close-a-ride.md) | "Your Tahoe car is booked. Make sure nobody else can join." |
| Add your flight | [`05-add-your-flight.md`](05-add-your-flight.md) | "Let the person who posted your SFO ride know your flight is UA 455." |
| Coordinate with your riders | [`06-coordinate-with-riders.md`](06-coordinate-with-riders.md) | "You've joined a ride to SFO with two other students. Get in touch with them to agree where to meet." |

## Before the tester arrives

1. Fresh sample data: `npm run db:seed` then `npm run rideshare:seed` (dev or
   preview database only), so every tester starts from the same six rides.
2. Sign in as a test student who isn't in any ride yet (for example
   `test.student4@stanford.edu`). For task 4, sign in as the organizer of the
   Tahoe ride (`test.leader@stanford.edu`).
3. Open `/` (Home), not `/rideshare`: finding Rideshare is part of the test.
4. Have the notes file open, and a timer.

## During the test (same rules as Assignment 5)

- Give the task in the words above, and nothing else. Don't explain how the
  feature works or why it's designed that way.
- No guidance, hints or explanations, and don't point at the screen. If they
  ask what to do: "Do whatever you'd try if I weren't here."
- Write down whether they finished, the path they took, and every place they
  paused, clicked the wrong thing or backed up.
- Every urge to explain is a bug worth noticing: write those moments down too.
- Finish with the short exit interview in each notes file.

## After the test

1. File a GitHub issue for each problem it surfaced (label `rideshare`,
   `user-test`), linking the notes file.
2. Fix them, and fill in "What we changed" in the notes file with the PR link.
3. Bring at least **two changes made because of user tests** to the
   checkpoint meeting.
