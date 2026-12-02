# Rating

Five stars plus the number: shows a course's average, and lets a student pick 1 to 5 stars in a review.

**Use** the display form (`gso-rating`) on course cards, course pages and professor pages. Use the input form (`gso-rating-input`) in the review form only.

**The consumer provides:** for display, the average to one decimal and the review count. For input, a `fieldset` with a legend ("Your rating") and five radio inputs, each followed by its star `label`.

- The number is always shown; the stars are `aria-hidden`. Give the wrapper an `aria-label` such as "Rated 4.6 out of 5 from 31 reviews".
- Round the stars to the nearest whole star, and show the exact average as text.
- With no reviews, show the text "No ratings yet" instead of five empty stars.
- In the input, each radio's accessible name is "1 star", "2 stars" and so on. Arrow keys move between stars.
- Input stars sit in round 44px targets that grow slightly on hover.
