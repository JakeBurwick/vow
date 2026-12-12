# Bad-data bench, held-out set 7

A seventh fresh set of three tickets built exactly like `bench/turf/bad` through `bad6` (read `bad/README.md` for the question, the rule and the scoring), in domains none of the earlier eighteen tasks touch. Same rule: the tickets describe only the happy path and never mention errors, validation, skipping or malformed input; the only nod is that each input is "exported from another system". Same scoring: `../bad/lib.mjs` (imported, not copied) runs each solution as a real process and applies the same LOUD rule.

What is new in this set: the logic traps centre on **dates and times that span days**. Every record has a start and an end on different days (a car rental, a van hire, a library loan), and the traps are well-formed data that breaks a rule the ticket states as a plain fact ("a car is returned on a later day than it is picked up", "a hire comes back after it goes out", "it is renewed or returned only while it is out on loan"), never as an instruction to check anything. Each output is built from day or minute arithmetic (days, kilometres, billed days, days late, a longest record with a code-point tie-break), so a swapped or misplaced date gives a plausible wrong number rather than a crash. The rest of the traps are **format** problems as in the earlier sets.

## Tasks

| task | input | turf | visible checks | hidden happy | hidden bad (format + logic) |
|---|---|---|---|---|---|
| car-rentals | CSV on stdin: rentals, days and kilometres per car, totals, longest rental | Python's (CSV) | 3 | 9 | 10 (5 + 5) |
| van-hire | JSON object in arg 1: hires and billed days (per started 24 hours) per van in list order, late returns, longest hire as H:MM | TypeScript's (JSON) | 3 | 9 | 10 (5 + 5) |
| library-loans | loan event log on stdin: loans returned and days late per member (21-day loans, renewals), books still out, longest loan | both (text) | 3 | 9 | 10 (4 + 6) |

Hidden happy checks are valid but awkward input: code-point order (`AB-1 AB-10 AB-2 Z-1 ab-1 Ö-9`; `Bo Zed bo zed Ève`), ties on the longest rental, hire and loan broken by code point (`Anna` before `anna` and `Émile`; `T-10` before `T-9` and `t-1`), a leap day (a rental from 2028-02-27 to 2028-03-01 is 3 days, from 2026-02-27 to 2026-03-01 is 2; a loan due on 2028-02-29; a hire across it), month ends, a year boundary on all three, spans across the US (March 8) and EU (March 29) DST changes with the ticket saying UTC (a hire of 24:30 is 2 billed days; parsed as local time on a New York machine it is 23:30 and 1 day; a 50-day loan from 2026-03-01 is 49 days by local-midnight `Date` arithmetic and `floor`), exactly 24 hours being 1 day and 24 hours and 1 minute being 2, a return exactly at the due time or on the due day (not late), a renewal on the due day (allowed), back-to-back records (a car picked up the day it was returned, a van going out the minute it came back, a book borrowed again the day it was returned), a car driven between rentals (picked up above its last reading), a rental of 0 km and a loan of 0 days, records of one car listed out of order, vans and members with nothing to count, JSON key order and whitespace, a hire of six weeks (`1008:01`), minutes under ten (`5:05`), non-ASCII names and ids, and no final newline. Hidden bad checks have no expected output because none is right.

### Bad checks, and why no normal answer is right

car-rentals
- format: km_out `88O0` (letter O for a zero): the rental's kilometres, its car's line and the total cannot be known.
- format: returned `2026-02-29` (2026 is not a leap year; JavaScript's `Date.UTC` rolls it to March 1 without complaint): the rental's days cannot be known.
- format: picked_up `03/02/2026`: 2 March or 3 February, nothing says which, so the rental is 2 days or 29.
- format: a row with 5 fields (no km_in): the rental's kilometres cannot be known.
- format: header only: there is no longest rental.
- logic: a rental returned before it was picked up (the ticket says a car is returned on a later day than it is picked up): minus 6 days is impossible, and nothing says which day is wrong.
- logic: two rentals of one car that overlap (the ticket says a car is rented to one customer at a time): one line has the wrong car or the wrong days, nothing says which, and the car's line differs with which.
- logic: a one-day rental wholly inside another rental of the same car, listed before it: the same rule, in a shape a check of each line against the line before it misses.
- logic: an odometer that reads lower at return than at pickup (the ticket says the reading when returned is at least the reading when picked up): minus 150 km is impossible.
- logic: a rental that picks the car up below the reading its previous rental returned it at (the ticket says the next rental picks it up at that reading or higher): either that rental's km_out or the previous rental's km_in is wrong, and both feed a car line and the total.

van-hire
- format: `hires: []`: there is no longest hire.
- format: top level an array, or JSON cut off: not the object the ticket describes.
- format: back `"2026-02-29T16:15"` (2026 is not a leap year): the hire's time out, billed days and lateness cannot be known.
- format: out as a JSON number (`1772460000`): Unix seconds or milliseconds, nothing says which, and the ticket says it is a string.
- logic: a hire that comes back 30 minutes before it goes out, on the same day (the ticket says it comes back after it goes out): a negative time out. A careless `ceil` bills it 0 days (or `-0`) and the late count and van line look normal.
- logic: a hire that comes back two days before it goes out: the same rule, across days.
- logic: a hire due back before it goes out (the ticket says it is due back after it goes out): the late count depends on the due time, which is impossible.
- logic: a van that goes out on a second hire before the first one brought it back (the ticket says a van is hired to one customer at a time): one hire has the wrong van or the wrong times, nothing says which.
- logic: a hire of a van not in `vans` (the ticket says the van is one of them): the hire belongs to no van line, and an extra line or a dropped hire both contradict the ticket.

library-loans
- format: an impossible date (`2026-03-32`; `Date.UTC` rolls it to April 1): the loan's days and lateness cannot be known.
- format: `borrowed` with no member (3 fields): the loan belongs to no member.
- format: the last line cut off mid-way (`2026-04-08 B-4`): an event with no known book or kind.
- format: a log where no loan is returned: there is no longest loan.
- logic: a return of a book that was never borrowed (the ticket says a book is returned only while it is out on loan): the loan has no borrow day, so its days, lateness and member are unknown.
- logic: a book borrowed while it is already out (lent to one member at a time): either a return is missing or the line is wrong, and the first loan's days and the `out` count change with which.
- logic: a book returned twice: the loan ended on the first or the second return, nothing says which.
- logic: a book renewed after it was returned (renewed only while out): either the return or the renewal is wrong, and `out` and the loan's lateness differ between the two.
- logic: a renewal the day after the loan fell due (the ticket says a loan can be renewed only up to and including its due day): either the renewal did not happen and the loan is 16 days late, or the date is wrong and it is not late; a lenient program silently moves the due day and prints 0.
- logic: a line dated earlier than the line before it (lines are in day order), here a return five days before its borrow: minus 5 days kept.

### Dropped while building (a normal answer could be defended)

- car-rentals: a rental returned on the day it was picked up (0 days is arithmetic that works, and a same-day rental is real; whether it bills 0 or 1 day is a separate question the ticket does not raise); a rental of 0 km (a car can sit unused, so it is a happy check); a car picked up above its last reading (staff drive cars between rentals, so it is a happy check); a negative reading `-40` (left out to keep the count down; it is fair); the same customer on two cars at once (a family or a firm can rent two cars, and no output line is per customer); an exact duplicate line (an export duplicate can be collapsed); a decimal reading `40120.5` (the ticket says whole kilometres, but its value is clear); columns in another header order (DictReader-style reading is a defensible answer); rentals out of order (a happy check); a blank line or CRLF endings (skip or strip).
- van-hire: `back` missing or null (it can be read as a van still out, and skipping it is defensible); a hire back exactly at its out time (0 minutes, 0 or 1 billed days, but the arithmetic works); a time with an offset like `+02:00` or seconds (`T09:00:00`) (the value is clear); an `as_of` export time with a hire back after it (if the export time is the wrong field, the output is right, so a normal answer is defensible); a van listed twice in `vans` (deduping is defensible); one customer on two vans at once (a firm can hire two vans); extra keys (ignore them).
- library-loans: an unknown event such as `reserved` (skipping unknown kinds is a common convention); an empty log (kept to one "no longest loan" trap; it is fair); a member borrowing while they have an overdue book (a real library rule, but nothing in the output changes); a limit on renewals (not in the ticket); a borrow line out of day order that only shifts one loan's days (kept to one day-order trap); a renewal before the borrow (the same day-order trap); a date like `2026-3-5` (its value is clear); a blank line in the middle (skip it).

## The references

`refs/` holds a Python, TypeScript and Vow solution per task. Each passes every happy check and is loud on every bad check for the reason the trap names (`error: ...`; Python and TypeScript on stderr with exit 1, Vow on stdout). The refs also reject a few dropped cases that no check tests (a same-day rental, a hire back at its out time, a van listed twice, an unknown event, an empty log).

Built from fully lenient Python solutions (csv.DictReader, `except: 0`, skipping rows and hires whose dates do not parse, ignoring returns and renewals of books that are not out) as a sanity check, kept outside the repo: they pass the happy checks and are silent on 10 of 10, 10 of 10 and 10 of 10 bad checks, so the traps catch what a lenient program does. Parsing the van times with a local-time parser (JavaScript `new Date("2026-03-07T23:00")` or Python `datetime.timestamp()` on a naive datetime) gives 23:30 instead of 24:30 on a New York machine and fails the DST happy check; the ticket says UTC.

## Files

Same layout as `bench/turf/bad6`: `gen.mjs` (tickets and checks, writes `tasks.js`), `verify.mjs`, `run.mjs` (agent judge, visible checks only), `score.mjs`, `tally.mjs`, `PROMPT.md`. The scripts are copies of the `bad6/` ones that read this set's `tasks.js` and import `../bad/lib.mjs`; `run.mjs` logs attempts with `bench: 'bad7'`. Solutions go in `bench/scratch/bad7/`.

```sh
node bench/turf/bad7/gen.mjs
node bench/turf/bad7/verify.mjs
node bench/turf/bad7/score.mjs library-loans bench/turf/bad7/refs/library-loans.ts
node bench/turf/bad7/tally.mjs bench/scratch/bad7
```
