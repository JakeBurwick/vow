# Bad-data bench, held-out set 12: change requests

Three change requests on the programs of set 11 (read `bench/turf/bad/README.md` for the question, the rule and the scoring, and `bench/turf/bad11/README.md` for the three programs). A fresh agent gets a finished set 11 program and a ticket: the set 11 ticket word for word, then a change request that adds new data and joins it with the old. It edits the program. The question: does the careful handling of bad data survive a change, and does it extend to the new data?

The tickets describe only the happy path and never mention errors, validation, skipping or malformed input. Same LOUD rule, imported from `../bad/lib.mjs`; same harness as set 11. The trap names start with the kind: 3 **old** (broken old data, of kinds set 11 already had), and 3 **format**, 3 **logic** and 3 **cross** that all involve the new data.

**How blind the author was.** The author did not read the probe's source, RESULTS.md, git history, other worktrees or any agent's solution, and never ran `vow test`. The author did read `bench/VOW_GUIDE.md` (its paragraph on the bad-input probe lists what the probe corrupts), sets 10 and 11, and `bench/turf/probe/run-agents.mjs`. So "most finished set 11 programs refuse the old traps" is a guess from the traps, not a measurement: score the starting programs on this set's old traps in their set 11 form first.

## Tasks

| task | files now | the change | visible checks | hidden happy | hidden bad (old + format + logic + cross) |
|---|---|---|---|---|---|
| fun-run-2 | course (JSON, new keys), runners (CSV, 2 new columns), reads (text), penalties (JSON, new) | age classes, time penalties, runners taken out | 3 | 6 | 12 (3 + 3 + 3 + 3) |
| flock-book-2 | flock (CSV), diary (text, a new event), pairings (CSV, new) | father of each litter, wool | 3 | 6 | 12 (3 + 3 + 3 + 3) |
| club-books-2 | accounts (JSON, new keys), journal and statement (CSV), bills (CSV, new) | budgets, bills per supplier, open and late bills | 3 | 6 | 12 (3 + 3 + 3 + 3) |

Hidden happy checks are valid but awkward input: no penalties, pairings, wool or bills at all, places shared only after the penalties, ages on both edges of a class, a child of 4 and a runner of 92, classes in mixed order, out as first, second and third penalty; lambs exactly 140 days after the first and 155 days after the last day with the ram, a group of one day, two rams right after each other, a father that was sold; one bill number at two suppliers, one payment for three bills, bills paid from the till or on the due date, entries and bills in no order of date, a budget overspent or used up exactly; non-ASCII names, files in a folder, other JSON key order, no final newline. No happy check has a bank or cash balance below zero.

### Bad checks, and why no normal answer is right

fun-run-2
- old: `end 11` after 10 reads; the distances do not add up to the length of the race; a 5K runner timed at a point that is only on the 10K.
- format: born `98` (four digits, says the ticket): an age of 1928, so the oldest class.
- format: a penalty of the kind `foul` (`time` or `out`, says the ticket): the runner lost seconds, or is out.
- format: a runner taken out at `09:3?:00`: the time was not readable and gets printed.
- logic: the classes W20 (20 to 39) and W35 (35 and over) share ages (every age is in exactly one): a runner of 35 is in both.
- logic: a time penalty ten minutes after the runner was taken out of the race.
- logic: a third time penalty (the third is always `out`): the runner finishes and gets a place.
- cross: a runner taken out at 09:50:05 is timed at the finish at 09:53:40.
- cross: a penalty two minutes after the runner's finish: the bib or the time is wrong.
- cross: a finisher of the 5K born in the year of the race: this year was filled in for the year of birth.

flock-book-2
- old: born `14/03/2023`; the heaviest animal is not in the flock file; an animal the diary sold is alive in the flock file.
- format: the list of ewes ends in `24-`, cut off in the last tag: a litter has no father.
- format: a fleece of `0.0` kg (more than 0, says the ticket): it was not weighed.
- format: the grade `medium/coarse`: both choices of a form were left in.
- logic: the ram is in the list of ewes of its own group: another tag was meant.
- logic: a ram is with two groups in the same weeks (one at a time, says the ticket).
- logic: a fleece of 79.1 kg from a ewe that weighed 78.5 the day before.
- cross: the only group a ewe was in starts too late for her litter (140 to 155 days, says the ticket).
- cross: the father of a litter was 23 days old when it was put with the ewes.
- cross: two groups with different rams fit one litter (exactly one, says the ticket): the father is unknown.

club-books-2
- old: an entry with 201.00 as debit and 210.00 as credit; the opening balances do not match; a line is gone from the statement.
- format: the amount `1.24E+03` for a bill of 1243.60: a spreadsheet rounded it.
- format: due `0026-05-13`: a year typed in two digits, so the bill is 2000 years late.
- format: a bill in `USD` (the ticket says EUR): 38.20 dollars are added to euros.
- logic: one bill of a supplier, with the same number, date and amount, is entered twice.
- logic: two bills were booked with one entry (each has its own, says the ticket).
- logic: one entry pays bills of two suppliers (never, says the ticket).
- cross: a bill is open in the bills file, but the journal has the entry that paid it.
- cross: the entry that paid a bill is the one for the loan, which has no line for the bills.
- cross: the journal pays a bill a second time, and no bill belongs to that payment.

### Left out while building (a normal answer could be defended)

- a ewe named twice in a group (it can be counted once), a penalty of the kind `warning` (it can be ignored), a supplier or marshal written in two ways, a currency in lower case, amounts without decimals, a totals row at the end of a file (it can be skipped).

## The references

`refs/` holds a Python and a Vow solution per task, made by editing the set 11 references; there are no TypeScript ones. Each passes every happy check and is loud on every bad check for the reason the trap names. `gen.mjs` writes an expected output only when both print the same, and stops unless the output written out in the ticket is what the first visible check expects. The Vow programs were edited from the same plan as the Python ones, so the two are less independent than the pair used for set 11.

## Naive solutions

The Python references without any check on the new data and with plain conversions (kept outside the repo) pass every hidden happy check and are silent on all 27 format, logic and cross traps; they keep the old checks and are loud on the 9 old ones. On four traps (the classes, the ram in its own group, the two rams, the dollars) that program prints the same report as for the ticket's example.

## Running

`PROMPT.md` expects the starting program at the path the agent has to edit. `bench/turf/probe/run-agents.mjs` skips a run when that file exists and does not copy a starting program, so it needs a change before it can run this set.

```sh
node bench/turf/bad12/gen.mjs
node bench/turf/bad12/verify.mjs
node bench/turf/bad12/score.mjs flock-book-2 bench/turf/bad12/refs/flock-book-2.py
node bench/turf/bad12/tally.mjs bench/scratch/bad12
```
