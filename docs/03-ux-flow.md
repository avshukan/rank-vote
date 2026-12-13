# UX Flow

## 1. Create poll

User opens the app

→ enters:

- question
- options (2–10)

→ clicks "Start poll"

→ gets a unique link

---

## 2. Share

User sends the link to others

---

## 3. Vote

Participant opens the link

→ sees question and options

→ ranks options using drag & drop or the ↑/↓ buttons; on a touch screen a
press and hold starts the drag, so a swipe over the list still scrolls

→ clicks "Submit"; on success the browser records the poll in `voted_poll_ids`
and opens its results with a "Vote submitted" banner. A failed submit keeps
the ranking and shows an inline error with Retry (ID-3)

A browser that has already voted on the poll goes from the vote link straight
to the results, before the poll loads (ID-3)

---

## 4. Results

The results page, `/poll/:id/results`, is public: anyone with the URL opens it,
with or without a vote (ID-5).

Participant sees:

- the poll title and the total number of ballots
- the winner, or all tied winners under "Tied winners"
- the score table: position, option text and score. Every group of equal
  scores shares a position range, and the next position skips past it: scores
  `5, 4, 4, 2` read `1`, `2-3`, `2-3`, `4`

With no ballots, "No votes yet" and the vote link `/poll/:id` with Copy replace
the winner and the table. The one link serves both cases, because a browser
that already voted is sent on to the results (ID-5)

→ clicks an option's score, its only entry point, to open that option's
Details view, `/poll/:id/results/options/:optionId` (ID-19). One row per place,
first to last, shows the points the place is worth, how many ballots put the
option there and the subtotal; the subtotals add up to the score. Each score
link's accessible name holds the score and the option text. The breakdown is
shown for any number of ballots, with no minimum threshold; with no ballots,
"No votes yet" replaces it

An unknown poll shows "Poll not found" and an unknown option "Option not
found", without Retry. A network error or `5xx` shows an error with Retry

---

## Not found

An unknown path, or one that runs past a route such as
`/poll/:id/results/extra`, renders the shared not-found page with a "Create a
poll" link to `/` (ID-18). A page that loads a poll renders the same component
inline with its own copy, such as "Poll not found". A `404` is final and offers
no Retry; other load failures keep it

---

## Notes

- no registration required
- voting is anonymous
- result is shown immediately after voting
