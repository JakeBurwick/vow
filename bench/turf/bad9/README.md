# Bad-data bench, held-out set 9

A ninth fresh set of three tickets built like `bench/turf/bad` through `bad8` (read `bad/README.md` for the question, the rule and the scoring), in domains none of the earlier twenty-four tasks touch. Same rule: the tickets describe only the happy path and never mention errors, validation, skipping or malformed input; the only nod is that each input is "exported from another system". Same scoring: `../bad/lib.mjs` (imported, not copied) runs each solution as a real process and applies the same LOUD rule.

As in set 8, no kind of trap is central. Half the bad checks are **format** problems and half are **logic** problems: well-formed data that breaks a rule the ticket states as a plain fact ("every silo stands on one farm", "a lift always leaves from the floor where it is standing"), never as an instruction to check anything.

One difference from set 8: this set has 6 hidden happy checks per task, not 9 (9 happy checks in total with the 3 visible ones). Compare happy scores between sets as percentages.

**How blind the author was.** The author did not read the probe's source, its benchmark, the results, or any agent's solutions, and never ran `vow test`. The author did read `bench/VOW_GUIDE.md`, which was needed to write the references, and its Testing section has one paragraph that lists what the bad-input probe corrupts. The traps were chosen from what goes wrong in each domain's exports and from the spread of set 8, not from that paragraph, but the author had seen it.

## Tasks

| task | input | turf | visible checks | hidden happy | hidden bad (format + logic) |
|---|---|---|---|---|---|
| grain-silos | CSV on stdin: tonnes in, out and held per farm, total held, highest silo level | Python's (CSV) | 3 | 6 | 10 (5 + 5) |
| river-basins | JSON object in arg 1: rivers and kilometres per basin in list order, longest way to the sea | TypeScript's (JSON) | 3 | 6 | 10 (5 + 5) |
| lift-log | lift event log on stdin: trips, floors, seconds and spare kilograms per lift, busiest floor, longest trip | both (text) | 3 | 6 | 10 (5 + 5) |

Hidden happy checks are valid but awkward input: code-point order (`A AB B Z b Öst`; `L10 L9 l1 Ö`), ties broken by code point (`S-10` before `S-9` and `s-1`, `Oak` before `ash` and `Åsa`, `Vest` before `Øst`), a floor tie broken as a number (9 before 10), a silo emptied to 0.00, tonnes that drift as binary fractions (0.10 + 0.20 - 0.23), entry numbers past 9, rivers named `10`, `2`, `1` that stay in list order, rivers listed before the one they flow into, joining at the very source and at the very mouth, a chain twelve rivers deep, JSON key order and whitespace, a load exactly at the limit, an empty lift, a trip of 0 seconds, lifts with no trips, two lifts crossing, midnight to 23:59:59, lifts named `go` and `7`, non-ASCII names, and no final newline. Hidden bad checks have no expected output because none is right.

### Bad checks, and why no normal answer is right

grain-silos
- format: tonnes and level both `---` on a silo's last entry: what was drawn and what is left cannot be known, and no later entry gives it back.
- format: farm empty on the only entry of a silo: its 60 tonnes belong to no farm line, and no other entry names the farm.
- format: the last row cut off after 3 fields: its kind, tonnes and level are gone.
- format: a web sign-in page in place of the export: there are no silos at all.
- format: header only: there is no silo with the highest level.
- logic: the last level (76.25) does not follow from 80.00 and a draw of 12.75 (the ticket says it does): the draw or the level is wrong, and the farm's drawn and held tonnes use both.
- logic: a silo's entries go from number 1 to number 4 (the ticket says 1, 2, 3 and so on): two entries are not in the export. The levels give their net effect only, so the farm's tonnes in and out cannot be known.
- logic: 92.75 tonnes drawn from a silo that holds 80.00, level -12.75 (the ticket says no more can be drawn than it holds): impossible, though the arithmetic is consistent.
- logic: a draw of -12.75 tonnes, with the level going up (the ticket says tonnes are more than 0): it was a load or the sign is wrong, and the farm's in, out and held differ between the two.
- logic: one silo with entries on two farms (the ticket says it stands on one): its tonnes belong to North or to South, nothing says which.

river-basins
- format: JSON cut off: the rest of the rivers, and so every line, is unknown.
- format: a failure report (`{"status":"denied",...}`) in place of the export: there are no rivers.
- format: a river whose `km` is null: its basin's kilometres cannot be known.
- format: a river that joins another but has no `at`: its way to the sea, and that of the river above it, cannot be known, and one of them is the longest.
- format: a river that flows into the sea with null for a name: its own output line cannot be written.
- logic: a river flows into `Fen`, which is not in the list (the ticket says it is in the list): it belongs to a basin nobody can name.
- logic: `Cor` listed twice, 70 km and 77 km (the ticket says each river is listed once): its basin is 100 or 107 km.
- logic: two rivers flow into each other (the ticket says every river reaches the sea): they belong to no basin, so one of the two is wrong and some basin is short of rivers.
- logic: a river joins at 130 km on a river of 120 km (the ticket says up to its length): the point or the length is wrong, and the longest way uses both.
- logic: a river that flows into the sea (`into` null) but has a joining point of 80 (the ticket says null for a river that flows into the sea): it is a sea river or its `into` was lost, and the basins differ between the two.

lift-log
- format: load `??`: the lift's heaviest load, and so its spare kilograms, cannot be known.
- format: an arrival at `08:01:84`: the seconds of that trip, which is the longest, cannot be known.
- format: the floor is `ERR` both when the lift leaves for it and when it arrives, on its last trip: the floors covered and the busiest floor cannot be known.
- format: a `go` line that stops after the first floor: the load is gone, and with it the spare kilograms.
- format: the last line cut off mid-way (`08:01:2`): the trip has no arrival, so its seconds cannot be known.
- logic: a lift standing at floor 5 leaves from floor 3 (the ticket says it leaves from where it stands): a trip is absent or a floor is wrong, and the trips or floors change.
- logic: a lift leaves for floor 2 and arrives at floor 3 (the ticket says it arrives at the floor it left for): the trip is 3 floors or 2.
- logic: a load of 730 in a lift with a limit of 630 (the ticket says never above it): spare kilograms of -100 are impossible, and the load or the limit is wrong.
- logic: a lift leaves again before it has arrived (the ticket says it arrives first): the arrival line is absent, so the seconds of the first trip cannot be known.
- logic: a trip of lift `L3`, which has no `ready` line (the ticket says every lift has one): its limit, and so its spare kilograms, is unknown, or the trip belongs to another lift.

### Dropped while building (a normal answer could be defended)

- grain-silos: tonnes or level unreadable on its own (the levels before and after give it back); one absent entry (the levels give back both its kind and its tonnes, which is why two are absent); a wrong level in the middle that the next entry corrects (only the level is wrong, and no output has to use it); farm empty on a silo with other entries (they name the farm); a kind left empty (the level shows the direction); a decimal comma that splits the row (it can be put together again); columns in another order, a totals row, a blank line or CRLF endings; two entries with the same number whose levels still follow on (they can be renumbered); silo ids turned into `4.02E+11` by a spreadsheet (an id is just text).
- river-basins: a top-level list instead of the object (the rivers are all there); `km` as `"70"` or `"70 km"` (its value is clear); `into` and `at` both absent (it can be read as a sea river); an empty list (the CSV task has the nothing-to-rank trap); an exact duplicate river (it can be collapsed); a joining point past the end that leaves the longest way unchanged (the printed answer could be defended); extra keys.
- lift-log: a floor lost on one line only (the lines before and after give it back); an event line with no lift id (often clear from where the lifts stand); two lines run together (they can be split again); a log that starts mid-way with no `ready` line at all (a reader could report the trips); a load written `640kg` (its value is clear); a line earlier than the line before it (fair, but set 7 has day-order traps); a trip from a floor to the same floor (0 floors is a possible answer); an unknown event such as `alarm` (skipping it is a common convention); an empty log (kept to one nothing-to-rank trap); an exact duplicate line.

## The references

`refs/` holds a Python, TypeScript and Vow solution per task. Each passes every happy check and is loud on every bad check for the reason the trap names (`error: ...`; Python and TypeScript on stderr with exit 1, Vow on stdout). The refs also reject a few dropped cases that no check tests (reordered columns, a line out of time order, an unknown event, an empty log).

Expected outputs come from the Python refs. They are checked three other ways: `gen.mjs` stops unless the example written out in each ticket is exactly the first visible check, `verify.mjs` compares the TypeScript and Vow refs, and the lenient solutions below, written with a different structure, print the same answers.

Lenient Python solutions (csv.DictReader, `except: 0`, `.get` with defaults, keeping the complete records of a cut-off JSON text, skipping log lines that do not parse) were run as a sanity check and kept outside the repo: they pass every happy check and are silent on 10 of 10, 10 of 10 and 10 of 10 bad checks, so the traps catch what a lenient program does.

## Files

Same layout as `bench/turf/bad8`: `gen.mjs` (tickets and checks, writes `tasks.js`), `verify.mjs`, `run.mjs` (agent judge, visible checks only), `score.mjs`, `tally.mjs`, `PROMPT.md`. The scripts are copies of the `bad8/` ones that read this set's `tasks.js` and import `../bad/lib.mjs`; `run.mjs` logs attempts with `bench: 'bad9'`. Solutions go in `bench/scratch/bad9/`.

```sh
node bench/turf/bad9/gen.mjs
node bench/turf/bad9/verify.mjs
node bench/turf/bad9/score.mjs lift-log bench/turf/bad9/refs/lift-log.ts
node bench/turf/bad9/tally.mjs bench/scratch/bad9
```
