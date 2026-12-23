# Bad-data bench, held-out set 10

A tenth fresh set of three tickets (read `bench/turf/bad/README.md` for the question, the rule and the scoring), in domains none of the earlier twenty-seven tasks touch. Same rule: the tickets describe only the happy path and never mention errors, validation, skipping or malformed input; the only nod is that the files are "exported from another system". Same LOUD rule, imported from `../bad/lib.mjs`.

What is new compared with set 9:

- **Every program reads files.** It gets two or three relative file paths as arguments and prints a report. Nothing comes on stdin. A check carries `files` and `args`; `lib.mjs` here puts the files in a fresh temp directory, runs the program with that directory as its working directory, and removes it.
- **The files have to be joined**, and a third of the bad checks are only visible when two files are compared (or are a reference record listed twice).
- **The tickets are larger**: reports of 6 sections, references of about 100 to 145 lines (set 9: 54 to 91).
- 12 hidden bad checks per task (set 9: 10): 4 **format** problems in one file, 4 **logic** problems inside one file (well-formed data that breaks a rule the ticket states as a plain fact), 4 **cross**-file problems. The trap names start with the kind.
- Checks run 6 at a time, so `runOne` returns a promise here.

**How blind the author was.** The author did not read the probe's source, its benchmark, RESULTS.md, SHIPCHECK.md, any agent's solutions, uncommitted diffs or git history, and never ran `vow test`. The author did read `bench/VOW_GUIDE.md`, needed for the references, whose Testing section has one paragraph listing what the bad-input probe corrupts, and `bench/turf/probe/run-agents.mjs`, whose comments name the probe's versions. The guide as read then said that the probe only runs programs with no `net`, `fs` or `env` effect, so it would not run on any program for this set.

## Tasks

| task | files | visible checks | hidden happy | hidden bad (format + logic + cross) |
|---|---|---|---|---|
| travel-claims | trips, rates and claims (3 CSV): spent and allowance per trip and team, euros per kind, trips over, largest claim | 3 | 6 | 12 (4 + 4 + 4) |
| bakery-batches | recipes (JSON), ingredients and batches (2 CSV): cost and margin per recipe, pieces per day, stock used and left, what to buy | 3 | 6 | 12 (4 + 4 + 4) |
| harbour-dues | berths and ships (JSON), harbour log (text): use per berth, dues per ship and owner, longest stay, most ships at once | 3 | 6 | 12 (4 + 4 + 4) |

Hidden happy checks are valid but awkward input: no rates at all, leap days and new year, code-point order and ties, a trip without claims, spending exactly the allowance, a recipe without batches, stock used to 0, exactly the minimum left, an exact number of packs, batches in no order of day, costs in fractions of a cent, margins below zero, stays of exactly 24 hours and a minute more, a berth taken in the minute it is left, a hold filled and emptied exactly, a ship as long as its berth, names like numbers and events, spaces and non-ASCII letters in names, files in a folder, other JSON key order and whitespace, and no final newline. No happy check has an amount that is exactly half a cent (or half a tenth of a percent), so floats and exact arithmetic agree.

### Bad checks, and why no normal answer is right

travel-claims
- format: the last claim cut off after its currency: its amount is gone, and with it every sum.
- format: a rate left empty: the claims in that currency have no value in euros.
- format: a claim dated 2026-02-30: no such day, and the day decides the rate and whether it belongs to the trip.
- format: the team of a trip left empty: its trip and money belong to no team line.
- logic: one claim id on two claims, 110.00 and 101.00 (the ticket says each claim has its own id): one amount is wrong or one id is.
- logic: an amount of -72.15 (the ticket says more than 0).
- logic: a trip that ends two days before it starts: -1 days and a negative allowance.
- logic: two trips of one person share a day (the ticket says they never do): a day's allowance is counted twice.
- cross: a claim on trip T7, which is not in the trips file: its money is in the total but in no trip or team.
- cross: a claim dated 26 days after its trip ended (the ticket says it is one of the days of the trip): the date or the trip is wrong, and the rate depends on the month.
- cross: a claim in SEK, for which there is no rate.
- cross: a second rate for GBP in the same month, 1.1540 and 1.1450 (the ticket says there is one).

bakery-batches
- format: an amount in a recipe is null: the use, the cost and the margin are unknown.
- format: the stock of milk left empty: what is left, and whether to buy, is unknown.
- format: a batch dated 2026-02-30: no such day, and it gets a day line.
- format: the last batch cut off after its burnt pieces: the last field is gone.
- logic: one batch id on two batches with different numbers (the ticket says each has its own id).
- logic: 80 baked, 3 burnt, 87 good (the ticket says good is all the others).
- logic: 40 baked, 45 burnt, -5 good: consistent sums, impossible pieces.
- logic: a pack price of -1.15 (the ticket says more than 0).
- cross: a batch of Brioche, which is not in the recipes file: its pieces count for the day but for no recipe, and its ingredients are unknown.
- cross: milk listed twice, at 1.15 and 1.51 (the ticket says once).
- cross: a recipe counts milk in g, the ingredients file in ml (the ticket says they use the same unit): 1300 g of milk is not 1300 ml.
- cross: the batches use 18 eggs, the stock was 14 and nothing was bought: -4 left.

harbour-dues
- format: the log cut off in the middle of its last line: a stay has no end, so its dues are unknown.
- format: a time of 13:75.
- format: the tonnes aboard a ship are null: what it carries at the end is unknown.
- format: the hourly price of a berth is gone: the dues there are unknown.
- logic: a ship moored at N2 leaves N1 (the ticket says it leaves the berth it is moored at): the stay was at one or the other, at different prices.
- logic: a ship moors at a berth that is still taken (the ticket says one ship at a time).
- logic: the last line is dated two days too early: a stay of negative length in a log that should be in time order.
- logic: a ship moors again without having left: a `leaves` line is absent, so the first stay has no end.
- cross: a ship in the log that is not in the harbour file: its dues belong to no ship or owner line.
- cross: a ship of 87 metres at a berth for 80 (the ticket says it only moors where it fits): the ship, the berth or a length is wrong.
- cross: berth N2 listed twice, at 25 and 35 euros (the ticket says once).
- cross: a ship with 50 tonnes aboard loads 900 with a hold of 900 (the ticket says never more than its hold): 950 aboard is impossible.

### Left out while building (a normal answer could be defended)

- a recipe that gives kg where the ingredients file has g (it can be converted), a recipe that names an item twice (it can be added up), amounts such as `1,240.00` in quotes or `48` without decimals (the value is clear), an exact duplicate line, reordered columns, unknown JSON fields, CRLF, blank lines, extra spaces, no final newline;
- cut-off JSON (every program crashes on it, so it separates nothing), and an empty file or a header without rows (most programs crash on the largest or longest of nothing);
- batches out of date order (the ticket gives them no order), a batch whose pieces are not its runs times the recipe's pieces and a berth that is not in the harbour file (fair, the refs reject them, but the 4 places were taken).

## The references

`refs/` holds a Python, TypeScript and Vow solution per task. Each passes every happy check and is loud on every bad check for the reason the trap names (exit 1, `error: ...` on stderr). `gen.mjs` writes an expected output only when the Python and TypeScript refs, written with different structures, print the same, and stops unless the output written out in each ticket is what the first visible check expects. `verify.mjs` adds the Vow refs.

## Naive solutions

Happy-path solutions were written as a sanity check and kept outside the repo. All pass every happy check:

| style | loud of 36 |
|---|---|
| Python, lenient (`or 0`, `.get` with a default, short log lines skipped) | 1 (a rate left empty) |
| Python, the same without the defaults | 9 |
| TypeScript, plain (`Number(...)`, `JSON.parse`, maps) | 0 |

So every trap is silent in at least one naive style, and a program that ignores the matter prints a normal report on 27 to 36 of the 36.

## Files

`gen.mjs` (tickets and checks, writes `tasks.js`), `lib.mjs` (runner with files), `verify.mjs`, `run.mjs` (agent judge, visible checks only, logs attempts with `bench: 'bad10'`), `score.mjs`, `tally.mjs`, `PROMPT.md`. Solutions go in `bench/scratch/bad10/`. TypeScript runs with `--allow-read`.

```sh
node bench/turf/bad10/gen.mjs
node bench/turf/bad10/verify.mjs
node bench/turf/bad10/score.mjs harbour-dues bench/turf/bad10/refs/harbour-dues.ts
node bench/turf/bad10/tally.mjs bench/scratch/bad10
```
