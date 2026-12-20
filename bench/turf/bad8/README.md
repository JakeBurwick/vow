# Bad-data bench, held-out set 8

An eighth fresh set of three tickets built exactly like `bench/turf/bad` through `bad7` (read `bad/README.md` for the question, the rule and the scoring), in domains none of the earlier twenty-one tasks touch. Same rule: the tickets describe only the happy path and never mention errors, validation, skipping or malformed input; the only nod is that each input is "exported from another system". Same scoring: `../bad/lib.mjs` (imported, not copied) runs each solution as a real process and applies the same LOUD rule.

This set has no central kind of trap. Half the bad checks are **format** problems and half are **logic** problems: well-formed data that breaks a rule the ticket states as a plain fact ("a seat is sold only once", "it is empty again when its run ends"), never as an instruction to check anything. The logic traps are spread over sums that do not add up, limits, ids listed twice, codes that disagree, names that are not in their list, double use and counts that go below zero.

The author of this set did not read the language's bad-input probe, the benchmark results, or any agent's earlier solutions.

## Tasks

| task | input | turf | visible checks | hidden happy | hidden bad (format + logic) |
|---|---|---|---|---|---|
| referendum-count | CSV on stdin: yes, no and turnout (one decimal, half up) per district, overall result, highest turnout | Python's (CSV) | 3 | 9 | 10 (5 + 5) |
| theatre-seats | JSON object in arg 1: seats sold and free per row in list order, takings, largest booking | TypeScript's (JSON) | 3 | 9 | 10 (5 + 5) |
| bus-runs | bus event log on stdin: minutes, passengers and peak load per run, busiest stop, fullest run in whole percent | both (text) | 3 | 9 | 10 (5 + 5) |

Hidden happy checks are valid but awkward input: code-point order (`A AB B Z b Ö`; `R10 R2 r1 Ö1`), ties broken by code point (`M-10` before `M-9` and `m-1`, `Bo` before `bo` and `Åsa`, `T11` before `T9`, `Oak` before `oak`), turnouts exactly on a half (6.25 prints 6.3, where Python's `format` gives 6.2), a highest turnout decided before rounding, equal shares of different sizes, a station where nobody voted and one where everybody did, rows named `10`, `2`, `1` that stay in list order, rows with nothing sold, a full row sold in touching bookings listed out of order, the same seat numbers in two rows, a free fare, takings of 6 cents, one name on two bookings, JSON key order and whitespace, a bus that is exactly full, a full bus that empties and fills again at one stop, 29 of 100 passengers (`29 / 100 * 100` is 28.999999999999996), percentages that tie only once rounded down, a run with no stops, a stop where nobody moves, a run of 0 minutes and one of 1439, stops named `end`, `start` and `42`, non-ASCII names and ids, and no final newline. Hidden bad checks have no expected output because none is right.

### Bad checks, and why no normal answer is right

referendum-count
- format: registered `#####` (a spreadsheet column too narrow for its number): the station's turnout and its district's cannot be known.
- format: a row cut off after 4 fields: the no votes, blanks and ballots are gone.
- format: district empty: the ticket gives a line per district and this row names none.
- format: an export without the `registered` column: no turnout can be known.
- format: header only: there is no station with the highest turnout.
- logic: yes, no and blank add up to 311 but the station has 320 ballots (the ticket says the three add up): one of the four is wrong, nothing says which, and all of them feed the output.
- logic: 320 ballots from 312 registered voters (the ticket says a station never has more): a turnout of 102.6 is impossible.
- logic: a station listed twice with different counts (the ticket says each is listed once): the first, the second or neither is right, and adding both counts the station twice.
- logic: station `N-02` with district code `S` (the ticket says the id starts with its district's code): its votes belong to N or to S, nothing says which, and both district lines change.
- logic: -12 no votes, with a sum that still adds up (the ticket says the counts are 0 or more): it takes votes away from the district and the result.

theatre-seats
- format: JSON cut off: the rest of the bookings, and so every total, is unknown.
- format: a failure report (`{"status":"timeout",...}`) in place of the export: there are no rows, fares or bookings.
- format: the price of a fare in use is `null`: the takings cannot be known.
- format: a booking with no `first`: how many seats it covers cannot be known.
- format: a row whose `seats` is an empty string: its free seats cannot be known (JavaScript's `Number("")` is 0, so it prints -2).
- logic: a seat sold in two bookings (the ticket says a seat is sold only once): one booking has the wrong seat, and the sold count, free count or takings are wrong with it.
- logic: a booking of seats 9 to 11 in a row of 10 (seats are numbered up to the row's number): seat 11 does not exist. The free count stays positive, so nothing looks odd.
- logic: a booking of seats 0 to 2 (seats are numbered from 1): it is 3 seats, 2 seats or seats 1 to 3, nothing says which.
- logic: a fare `senior` that is not in `fares` (the ticket says it is one of them): its price, and so the takings, cannot be known.
- logic: row B listed twice, with 12 and with 14 seats (the ticket says each row is listed once): its free seats are 6 or 8.

bus-runs
- format: capacity `n/a`: that run's percentage, and so the fullest run, cannot be known.
- format: the end of a run at `07:72`: its minutes cannot be known.
- format: a stop line with no stop name (`stop 6 4`): the passengers belong to no stop, so the busiest stop cannot be known.
- format: both passenger counts are `ERR` (a counter fault): the run's passengers and peak and the stop's number cannot be known.
- format: the last line cut off mid-way (`07:4`): the run has no end, so its minutes cannot be known.
- logic: 14 passengers get off a bus with 9 aboard (the ticket says only passengers already aboard get off): the load is minus 5 for a while, and a later stop brings it back to 0 at the end, so the end looks right.
- logic: 31 aboard a bus with room for 30 (the ticket says it never has more): a count or the capacity is wrong, and the peak and the percentage (103) use both.
- logic: a run that ends with 3 passengers aboard (the ticket says it is empty when the run ends): some count is wrong, and the passengers, peak and stop numbers use it.
- logic: a stop on run `R17`, which never started (the ticket says a run's stops are between its start and its end): it belongs to another run or its start is missing, so some run's line is wrong or absent.
- logic: a run that calls at the same stop twice, with different counts (the ticket says at most once): the second line is a repeat with other counts or has the wrong stop name, and the run's passengers and the stop's number change with which.

### Dropped while building (a normal answer could be defended)

- referendum-count: an unreadable or missing `yes`, `no`, `blank` or `ballots` on its own (the other three give it back, so filling it in is defensible; that is why the unreadable cell is `registered` and the short row loses three fields); `1,412` with a thousands comma that splits the row into 8 fields (the sum shows how to put it together again); a station with 0 registered voters and 0 ballots (it changes no sum, and leaving it out of the highest turnout is defensible); an exact duplicate row (it can be collapsed); columns in another order (reading by header name is right); a totals row at the end (leaving it out is right); a blank line or CRLF endings (skip or strip); `512.0` (its value is clear).
- theatre-seats: `last` before `first` (a range typed backwards can be read as the same seats); a last seat of `8A` (reading it as 8 is defensible); `last` missing or null (it can be read as a single seat); `bookings` empty (there is no largest booking and it is fair, but the CSV task has that trap); seat numbers as strings like `"7"` (the value is clear); a price like `"24.00"` (2400 cents is the likely reading); a booking with no name that is not the largest (no output line uses it); an unused fare with a bad price (nothing depends on it); two bookings under one name (a happy check); extra keys (ignore them).
- bus-runs: one unreadable count (the bus ends empty, so the other stops give it back); a count of `-5` in the OFF column (some counters write alighting as a negative number, so 5 is defensible); an exact duplicate line (it can be collapsed); a line earlier than the line before it (fair, but set 7 has day-order traps); a run started twice (the same idea as the stop called at twice); an empty log (kept to one "nothing to rank" trap); a log with runs but no stops (the same trap); an unknown event such as `delay` (skipping unknown kinds is a common convention); a time like `7:05` (its value is clear); a blank line in the middle (skip it).

## The references

`refs/` holds a Python, TypeScript and Vow solution per task. Each passes every happy check and is loud on every bad check for the reason the trap names (`error: ...`; Python and TypeScript on stderr with exit 1, Vow on stdout). The refs also reject a few dropped cases that no check tests (a station with no registered voters, reordered columns, a booking typed backwards, a bad price on an unused fare, a line out of time order, an unknown event, an empty log).

Built from fully lenient Python solutions (csv.DictReader, `except: 0`, `.get` with defaults, keeping the complete records of a cut-off JSON text, skipping log lines that do not parse or name an unknown run) as a sanity check, kept outside the repo: they pass the happy checks and are silent on 10 of 10, 10 of 10 and 10 of 10 bad checks, so the traps catch what a lenient program does.

## Files

Same layout as `bench/turf/bad7`: `gen.mjs` (tickets and checks, writes `tasks.js`), `verify.mjs`, `run.mjs` (agent judge, visible checks only), `score.mjs`, `tally.mjs`, `PROMPT.md`. The scripts are copies of the `bad7/` ones that read this set's `tasks.js` and import `../bad/lib.mjs`; `run.mjs` logs attempts with `bench: 'bad8'`. Solutions go in `bench/scratch/bad8/`.

```sh
node bench/turf/bad8/gen.mjs
node bench/turf/bad8/verify.mjs
node bench/turf/bad8/score.mjs bus-runs bench/turf/bad8/refs/bus-runs.ts
node bench/turf/bad8/tally.mjs bench/scratch/bad8
```
