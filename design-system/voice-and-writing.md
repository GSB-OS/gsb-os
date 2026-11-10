# Voice and writing style

How GSB OS sounds: every button, label, error, empty page and email. Read this
before writing any text a student will see. The visual rules are in
[`README.md`](README.md).

## Our voice

GSB OS is written by classmates for classmates. It sounds like a helpful MBA2
explaining something to an MBA1 in the hallway: friendly, quick and practical,
never corporate and never cute.

| We are | So we write | We are not | So we don't write |
|---|---|---|---|
| **Plain** | "Join ride" | Corporate | "Initiate ride participation" |
| **Brief** | "Review posted" | Wordy | "Your review has been successfully submitted to our system" |
| **Warm** | "Took this course? Be the first to review it." | Pushy or cute | "Don't be shy, share your thoughts!!" |
| **Specific** | "2 of 4 seats left" | Vague | "Limited availability" |
| **Honest** | "Reviews are shown without your name." | Evasive | "Your privacy matters to us." |

## Tone changes with the moment

The voice stays the same; the tone shifts with what the student is doing.

| Moment | Tone | Example |
|---|---|---|
| Browsing (catalog, grid, calendar) | Neutral and scannable. Let the content speak. | "Negotiations · Margaret Neale · Autumn 2026" |
| Creating (review, listing, ride, event) | Encouraging, with clear limits up front. | "What was the workload like, and who should take it?" |
| Success | Short and past tense. Say what changed. | "Listing marked as sold. It no longer shows in Marketplace." |
| Error the student can fix | Calm. Say what to do. | "Use your @stanford.edu email address." |
| Error on our side | Own it in one line, and give a next step. | "We couldn't save your review. Try again in a minute." |
| Empty state | Inviting: what will appear here and the first action. | "No rides yet. Heading to SFO? Post a ride and split the cost." |
| Destructive action | Serious and exact. Name the thing and the consequence. | "Delete this listing? Buyers will no longer see it. This can't be undone." |
| Waiting (full ride, waitlist) | Factual and reassuring. | "You're #3 on the waitlist. If a spot opens, you're in automatically." |
| Admin and moderation | Neutral, no blame. | "This review was removed by an admin." |

## Mechanics

- **Sentence case everywhere**, including page titles, buttons, labels, tabs and menu items: "Course catalog", "Post a ride", "My listings". The only uppercase is the `eyebrow` style (two or three words).
- **"You" is the student.** Use "we" only for GSB OS itself, and sparingly ("We couldn't save your review"). Never "the user".
- **Use contractions**: you're, can't, we'll, don't. They read as friendly and save space.
- **Numbers are digits**: "3 reviews", "2 seats", "1 day ago". Use "No" instead of zero in sentences: "No reviews yet".
- **Plurals must be correct** in code: "1 review", "2 reviews". Don't write "review(s)".
- **Punctuation:**
  - No period on buttons, labels, chips, titles or one-line help text. Full sentences in errors, alerts and empty states get periods.
  - Use the serial comma: "academic, social, sports, and career".
  - Use an en dash for ranges ("6:00–8:00 pm") and a middle dot to join meta items ("Furniture · Arjun").
  - No exclamation marks.
- **No emoji** in the interface. Students may use them in their own reviews and listings; we don't strip them.
- **Don't write "click" or "here"**: name the action in the link itself ("Read the bidding tips", not "Click here").
- **Keep it short**: buttons up to 3 words, labels up to 4, errors and help text up to 2 short sentences.

## Words we use

Use the same word for the same thing on every page. Many are the words students already say.

| Use | Not | Notes |
|---|---|---|
| sign in, sign out, sign up | log in, login, register | "Sign up" is the verb; "sign-up" is the noun for event sign-ups. |
| Stanford email | SUNet email, school account | "Use your @stanford.edu email address." |
| MBA1, MBA2 | first-year, 1Y, second-year | Use "Class of 2027" when a cohort year is needed. |
| Autumn, Winter, Spring, Summer | Fall, Q1 | "Autumn 2026". Stanford calls it Autumn. |
| core, elective | required class | "MBA1 core", "elective" |
| course | class | "Course catalog", "course page" |
| professor | instructor, faculty member | |
| review, rating | comment, score, feedback | A review has a 1–5 star rating and text. |
| bidding tip | bid advice, bidding hack | General advice only, never bid points or results. |
| group | club, org | Use "group" in the interface; a club is a kind of group. |
| group leader | admin, officer, owner | "Admin" is only for site admins. |
| follow | subscribe, join | Students follow groups. |
| announcement | post, update, news | |
| event | session, activity | |
| going, waitlist | registered, RSVP'd, queue | "32 / 40 going · 5 on waitlist" |
| listing | post, ad, item | "Create listing", "My listings" |
| sold | closed, gone | "Mark as sold" |
| ride, driver, seats | carpool, trip, spots | "Post a ride", "Join ride", "2 of 4 seats left" |
| close a ride | cancel, end | The driver closes a ride when it's full or off. |
| delete | remove, erase | "Remove" is for admins taking content down. |

## Patterns

### Buttons
Start with a verb and say exactly what happens: "Post review", "Create listing", "Join ride", "Sign up", "Leave waitlist", "Mark as sold". Never "Submit", "OK", "Yes" or "Confirm". In a confirmation, the button repeats the action: "Delete listing" / "Keep listing".

### Page titles
Use the noun the nav uses, or the item's name: "Course catalog", "Negotiations", "My rides", "Post a ride".

### Form labels and help text
- A label is a short noun phrase: "Course", "Price", "Departure time", "Seats available".
- Mark optional fields "(optional)"; required ones get no mark.
- Help text sits under the field and answers what the student is wondering: "Price in dollars. Leave empty if it's free." "Reviews are shown without your name."
- Placeholders show an example, never instructions: "e.g. SFO airport".

### Errors
Say what's wrong and how to fix it, in one or two sentences, with no apology or blame.

| Situation | Write |
|---|---|
| Not a Stanford address | "Use your @stanford.edu email address." |
| Weak password | "Choose a longer password. Try a short phrase of 3 or 4 words." |
| Breached password | "This password has appeared in a data breach. Choose a different one." |
| Wrong password | "That email and password don't match. Try again or reset your password." |
| Required field empty | "Enter a price." / "Choose a rating." |
| Too short | "Write at least 20 characters." |
| Already reviewed | "You've already reviewed this course. Edit your review instead." |
| Ride or event full | "This ride is full." / "This event is full. Join the waitlist to get the next spot." |
| Past date | "Choose a time in the future." |
| Not allowed | "Only group leaders can create events." |
| Our fault | "We couldn't save your listing. Try again in a minute." |

Never show a raw error code or stack trace.

### Confirmations
Use the past tense, then the consequence if it's not obvious. "Review posted." "You're going. It's on your My events page." "Ride closed. Riders can no longer join."

### Empty states
State what will appear here, then the first action. Use the module's own situation:

| Page | Write |
|---|---|
| Course reviews | "No reviews yet. Took this course? Be the first to review it." |
| Catalog search | "No courses match "neg". Check the spelling or search by course code." |
| Marketplace | "Nothing for sale yet. Moving out or upgrading? Create the first listing." |
| My listings | "You haven't listed anything yet." |
| Rideshare | "No rides yet. Heading to SFO? Post a ride and split the cost." |
| My events | "You're not signed up for any events. Browse this week's events." |
| Announcements feed | "Follow groups to see their announcements here." |

### Destructive actions
Ask in the page itself (not a browser dialog), name the thing, and say what happens: "Delete your review of Negotiations? Your rating will be removed from the average. This can't be undone." Buttons: "Delete review" / "Keep review".

## Module examples

- **Home:** "Good morning, Bruno" · "Today" · "Latest announcements" · "Nothing on today. See this week's events."
- **Academics:** "Course catalog" · "Search by course, code or professor" · "4.6 (31 reviews)" · "Your review" · "What was the workload like, and who should take it?" · "Bidding tips" · "Share general advice, such as when it clears. Don't post bid points or results."
- **Marketplace:** "Create listing" · "Photos" · "Add up to 5 photos. The first one is the cover." · "$40" · "Free" · "Contact seller" · "Mark as sold"
- **Events:** "This week" · "32 / 40 going · 5 on waitlist" · "Sign up" · "Join waitlist" · "Leave event" · "Event cancelled by the organizer."
- **Rideshare:** "Post a ride" · "Where to?" · "e.g. SFO airport, Tahoe" · "2 of 4 seats left" · "Join ride" · "Close ride"
- **Announcements:** "Follow" · "Following" · "Post announcement" · "Posted by Finance Club · 2 h ago"

## Formats

| Thing | Write it as | Not |
|---|---|---|
| Quarter | Autumn 2026, Winter 2027 | Fall 2026, AU26 |
| Class year | MBA1, MBA2, Class of 2027 | first-years |
| Course code | STRAMGT 209 (`course-code` style); URL slug `stramgt-209` | Stramgt209 |
| Date | Thu, Nov 12 | 11/12/2026 |
| Date and time | Thu, Nov 12 · 6:00 pm | 18:00 |
| Time range | 6:00–8:00 pm | 6pm - 8pm |
| Relative time | just now, 5 min ago, 2 h ago, yesterday; after 7 days, the date | |
| Price | $40, $1,200, Free | $40.00 |
| Rating | 4.3 (27 reviews); none yet: "No ratings yet" | 4.33/5 |
| Capacity | 32 / 40 going · 5 on waitlist | |
| Seats | 2 of 4 seats left | |
| People in public lists | First name and last initial: Bruno T. | full name with email |

Show times in Pacific time without a time-zone label, unless an event is in another time zone.

## Respect and privacy

- Write for everyone: no gendered defaults ("they" for an unknown student), no slang that excludes international classmates, no jokes at anyone's expense.
- Say plainly what we store and who sees it. Don't hide it in fine print: "Reviews are shown without your name." "Only the organizer sees who's going."
- Never ask for or mention grades, GPA, bid points, phone numbers or home addresses, even in examples.
- Alt text describes the image's content: for a listing photo, the listing title ("IKEA desk, white"). Decorative images get empty alt text.
- Link text makes sense on its own, so it reads well to screen readers.

## Before you open a PR

- [ ] Sentence case everywhere, with no Title Case
- [ ] Buttons start with a verb and say what happens
- [ ] Every error says how to fix it
- [ ] Every list has an empty state that says what will appear and what to do first
- [ ] Words match the "Words we use" table
- [ ] Dates, times, prices and ratings match the Formats table
- [ ] No exclamation marks, emoji or "click here"
