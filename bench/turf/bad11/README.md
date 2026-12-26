# Bad-data bench, held-out set 11

An eleventh fresh set of three tickets (read `bench/turf/bad/README.md` for the question, the rule and the scoring), in domains none of the earlier thirty tasks touch. Same rule: the tickets describe only the happy path and never mention errors, validation, skipping or malformed input; the only nod is that the files are "exported from another system". Same LOUD rule, imported from `../bad/lib.mjs`. The harness is the one of set 10: every program reads two or three files named by its arguments, the files have to be joined, and each task has 4 **format**, 4 **logic** and 4 **cross**-file bad checks. The trap names start with the kind.

What is different from set 10: the bad checks were chosen from what goes wrong in each domain (race timing, flock records, bookkeeping), not by moving set 10's checks to new nouns, and none was picked from the list in the guide's probe paragraph. Some still need the same kind of check as an earlier one (time order, an unknown reference).

**How blind the author was.** The author did not read the probe's source, its benchmark, RESULTS.md, any agent's solutions, uncommitted diffs or git history, and never ran `vow test`. The author did read `bench/VOW_GUIDE.md` (its paragraph on the bad-input probe lists what the probe corrupts), set 10 in full, and `bench/turf/probe/run-agents.mjs`, which quotes that list and names the probe's versions.

## Tasks

| task | files | visible checks | hidden happy | hidden bad (format + logic + cross) |
|---|---|---|---|---|
| fun-run | course (JSON), runners (CSV), reads (text log): places and pace, fastest legs, who stopped where, metres per club | 3 | 6 | 12 (4 + 4 + 4) |
| flock-book | flock (CSV), diary (text log): animals per breed, litters per ewe, daily gain, sales, heaviest, waiting times | 3 | 6 | 12 (4 + 4 + 4) |
| club-books | accounts (JSON), journal and statement (2 CSV): balances, result, bank movements per month, entries not handled yet | 3 | 6 | 12 (4 + 4 + 4) |

Hidden happy checks are valid but awkward input: a race of one runner and one point, a race nobody entered and a log with no reads, shared places and leg ties, bib 9 before bib 10, races over noon, two races with the same points in another order, names like numbers; a flock of one dead animal, a sale on the first possible day, overlapping waiting times, litters around a leap day, a ewe that dies on the day it lambs, weight lost or unchanged, animals the diary never names, many events on one day; a statement without lines, an overdrawn account, an income account below zero, a year from April to March, entries out of date order, accounts nobody uses, one account twice in an entry; non-ASCII names, files in a folder, other JSON key order and whitespace, no final newline. No happy check has a daily gain of exactly half a gram.

### Bad checks, and why no normal answer is right

fun-run
- format: two reads run together on one line: a program that takes the first three fields loses a finisher.
- format: a read at `09:49` without its seconds: the time, pace and possibly the place are unknown.
- format: the club of a runner is `#N/A`: a failed spreadsheet lookup, not a club.
- format: a letter in a club name is U+FFFD: the club is split into two lines.
- logic: a runner at the finish who was never at the point before it (the ticket says every point is timed): a read is lost or the course was cut.
- logic: `end 11` after 10 reads: one is gone, and a finisher becomes a runner who stopped.
- logic: legs of 2600, 1400 and 3300 metres in a race of 10000 (the ticket says they add up).
- logic: the clock goes back five minutes in the middle of the file (the ticket says time order): every time after it is wrong.
- cross: runners pass a point before their race started: a leg of -50 seconds.
- cross: 4100 metres in 75 seconds: nobody runs 55 metres a second.
- cross: a 5K runner is timed at a point that is only on the 10K: the bib, the race or the point is wrong.
- cross: 3 entered for the 5K, 2 of them in the runners file (the ticket says the numbers are the same): a runner is gone from the report.

flock-book
- format: born `05/02/2024`: 5 February or May 2, and the age at the sale depends on it.
- format: a weight of `301` (always one decimal, says the ticket) for a lamb of 19.4 kg six weeks before.
- format: the mother tag `23-Jan`, which a spreadsheet made of 23-01: a ewe loses a lamb.
- format: the sex `?`: the animal is counted as neither or as the wrong one.
- logic: the mother of three lambs is a ram.
- logic: two litters of one ewe 47 days apart (the ticket says at most one in a calendar year).
- logic: an animal is weighed seven months after it was sold: the weight belongs to another animal.
- logic: an animal is sold 14 days into a waiting time of 28 (the ticket says it is not): one of the two lines is wrong.
- cross: a lamb is weighed 11 days before it was born.
- cross: the diary has two lambs in a litter, the flock file one (the ticket says all have a line).
- cross: an animal the diary sold is alive in the flock file (the ticket says the status is the one after the last line).
- cross: an animal of 84.0 kg, more than any other, is not in the flock file.

club-books
- format: `1,064.50` without quotes in a CSV line: read by position, the debit is 1 and the credit 64.50.
- format: an amount `1.250` (always two decimals, says the ticket): 1250 or 1.25.
- format: an account of the kind `misc`: it is in no total and the side a debit raises is unknown.
- format: `1250.4` cents (whole cents, says the ticket): the balance is in euros.
- logic: an entry with 201.00 as debit and 210.00 as credit.
- logic: the entry numbers go from 4 to 6 (the ticket says without gaps): an entry is gone.
- logic: at the start of the year the assets are 1330.40, liabilities and equity 880.40 (the ticket says equal).
- logic: a line is gone from the statement: the next balance does not follow, and a paid entry is listed as waiting.
- cross: the bank paid 154.60, the journal has 145.60 (the ticket says the same amount).
- cross: the statement starts from a balance 100.00 above the one in the accounts file (the ticket says the same).
- cross: an entry dated in the year before the financial year.
- cross: the bank handled an entry three days before the date of the entry (the ticket says on that date or later).

### Left out while building (a normal answer could be defended)

- a bib written `007`, `41,5` as a weight, `45.60-` or `(45.60)` for a negative amount, a distance as the text "2600" (the value is clear), a header line repeated in the middle of a file (it can be skipped), columns in another order;
- a name with a comma that shifts the columns (the same mechanism as the amount with a comma), a JSON key that is there twice (every standard parser hides it);
- a ewe that lambs when it is two months old and a lamb older than its mother (fair, the refs reject the second, but the places were taken).

## The references

`refs/` holds a Python, TypeScript and Vow solution per task. Each passes every happy check and is loud on every bad check for the reason the trap names (exit 1, `error: ...` on stderr). `gen.mjs` writes an expected output only when the Python and TypeScript refs, written with different structures, print the same, and stops unless the output written out by hand in each ticket is what the first visible check expects. `verify.mjs` adds the Vow refs.

## Naive solutions

One happy-path solution per task in plain TypeScript (`Number(...)`, `new Date(...)`, `JSON.parse`, maps) was written as a sanity check and kept outside the repo. All three pass every hidden happy check and are loud on 0 of the 36 bad checks. On two of them (the sale during the waiting time, the unknown heavy animal) the naive program prints the same report as for the ticket's example; on the other 34 the report changes.

## Files

`gen.mjs` (tickets and checks, writes `tasks.js`), `lib.mjs` (runner with files), `verify.mjs`, `run.mjs` (agent judge, visible checks only, logs attempts with `bench: 'bad11'`), `score.mjs`, `tally.mjs`, `PROMPT.md`. Solutions go in `bench/scratch/bad11/`. TypeScript runs with `--allow-read`.

```sh
node bench/turf/bad11/gen.mjs
node bench/turf/bad11/verify.mjs
node bench/turf/bad11/score.mjs flock-book bench/turf/bad11/refs/flock-book.ts
node bench/turf/bad11/tally.mjs bench/scratch/bad11
```
