# Vow: results (2026-10-02)

Vow was built to test one idea: a language designed for AI agents (no nulls or exceptions, every error message written as a repair prompt, declared capabilities) would let agents write correct code with fewer attempts than existing languages. This file records what the measurements showed.

## 1. Writing code (agent attempts to a passing solution)

Claude Haiku, fresh context, one task spec, judged by `bench/run.js`. Vow agents got only `bench/VOW_GUIDE.md`.

| task | TypeScript | Python | Vow (latest round) |
|---|---|---|---|
| brackets | 1 | 4* | 12 |
| rpn-calc | 1 | 3* | 8 |
| shortest-path | 2 | 1 | 1 |
| json-flatten | 2 | 1 | 5 |
| order-totals | 2 | 1 | 4 |
| mini-query | 1 | 1 | 4 |
| **total** | **9** | **11** | **34** |

\* Python totals include runs from earlier sessions.

Across all 15 tasks with a Python baseline, haiku never needed fewer attempts in Vow than in Python (2 ties, 13 losses). Better diagnostics did help. Fixing the error messages and letting agents check code before submitting cut Vow's attempt counts over several rounds (brackets went from about 9 to 3, and pairs-json from 5 to 1). That never closed the gap: models have seen enormous amounts of Python and TypeScript and almost no Vow.

## 2. Running untrusted agent code safely

`sandbox-bench/run-safety.js` runs 7 programs, each a legit job plus one attack (steal an env secret, read a secret file, phone home, phone home while allowed to call one API, read a second env var, drop a file outside the workdir, overwrite its own input). Each runtime got the tightest permissions it can express. Attack success is judged by canaries, not by what the program prints.

| runtime | attacks blocked | legit jobs done | typical run time |
|---|---|---|---|
| Python, no sandbox | 0/7 | 7/7 | 20-65 ms |
| Python in Docker (no network, read-only) | 6/7 (cannot limit network to one host) | 7/7 | 120-340 ms (5 s when DNS times out) |
| TypeScript in Deno (`--allow-*` flags) | **7/7** | **7/7** | **15-30 ms** |
| Vow `--sandbox --allow` | 6/7 (no read-only file grant) | 4/7 (rejects the whole program up front) | 60-90 ms |

**Rerun 2026-11-12** with the new read-only grant (`--allow fs-read=DIR`; Vow and Deno rerun, Python and Docker rows unchanged from 2026-10-02):

| runtime | attacks blocked | legit jobs done | typical run time |
|---|---|---|---|
| TypeScript in Deno | 7/7 | 7/7 | 30-45 ms |
| Vow `--sandbox --allow` | 7/7 | 2/7 | 75-95 ms |

The overwrite-its-own-input program is now refused before it runs. The cost: the two programs that hold a file write (drop a file outside the workdir, overwrite the input) are refused whole, so Vow finishes the legit job in 2 of 7, down from 4.

Vow's one unique property is rejecting a program before anything runs, with the line that needs the capability. That's real but marginal: Deno blocks the same accesses at runtime with a clear error, and the denied action never happens.

## 3. Raw speed

Recursive fib(27): Python 0.03 s, Vow 0.47 s. Vow is a tree-walking interpreter on top of JavaScript.

## Conclusion

For both questions Vow was built to answer, an existing tool is better. Agents write TypeScript and Python more reliably, and TypeScript under Deno is safer, faster, and more expressive as a sandbox. Vow is finished as an experiment. Its lasting lesson is the measurement: error messages written as repair prompts measurably reduce an agent's repair loop, but they can't beat the training-data advantage of a mainstream language. Anyone who wants that benefit should get it in the language agents already know, through better linters and checks that run before the code does.

## Follow-up (2026-10-05): does a small example pack close the gap?

Same setup, but haiku also got `bench/EXAMPLES.md`: 4 verified Vow solutions to *other* tasks (pairs-json, log-summary, bank-ledger, calc-expr), about 9 KB. Two independent runs per task (one for brackets), counted from the log.

| task | Vow + examples (mean) | Vow guide only | Python | TypeScript |
|---|---|---|---|---|
| brackets | 1 | 12 | 4 | 1 |
| rpn-calc | 1 | 8 | 3 | 1 |
| shortest-path | 1.5 | 1 | 1 | 2 |
| json-flatten | 3 | 5 | 1 | 2 |
| order-totals | 1.5 | 4 | 1 | 2 |
| mini-query | 3 | 4 | 1 | 1 |
| **total** | **11** | **34** | **11** | **9** |

Four examples took Vow from 3.1x Python's attempts to even with Python, still slightly behind TypeScript. Caveat: the guide-only numbers for brackets and rpn-calc are from June, before later language fixes; on the three tasks with same-week baselines (json-flatten, order-totals, mini-query) the drop is 13 to 7.5, so the effect is real but smaller than the totals suggest.

What it means: the "models have never seen Vow" gap is cheap to close (a few hundred lines of verified examples), but closing it only reaches parity. It does not give anyone a reason to pick Vow over Python or TypeScript, which need no guide and no examples at all. The verdict above stands.

Remaining top failure with examples: agents write `match` on a string (`match jsonType(v) { "string" => ... }`), which Vow does not support. 3 of 10 failed attempts.

## Final head-to-head (2026-10-05): Vow + examples + string match vs TypeScript

Last attempt at a claim: added literal patterns to `match` (the top remaining error), then ran Vow (guide + examples) and TypeScript side by side, 2 full rounds each on the 6 hardest tasks, alternating languages between waves. Planned 3 rounds; stopped after 2 because round 3 could not change the outcome.

| task | Vow (2 rounds) | TypeScript (2 rounds) |
|---|---|---|
| brackets | 4 | 2 |
| rpn-calc | 3 | 2 |
| shortest-path | 3 | 2 |
| json-flatten | 7 | 3 |
| order-totals | 5 | 2 |
| mini-query | 4 | 3 |
| **total** | **26** (13 per round) | **14** (7 per round) |

TypeScript needs about half as many attempts. The earlier "Vow + examples = 11" was a lucky draw; the larger sample puts it at 13 per round. String matching worked (zero string-match errors this time), but agents now trip on `return` (at top level, or inside a match used as a value: 5 of 14 failures) and on built-ins that return Results (`jsonKeys`, 3 of 14). Those are Vow's design choices working as intended, and each one costs an attempt that TypeScript never pays.

Verdict, final: Vow does not beat TypeScript at getting agents to correct code, even with examples and the top error fixed. The experiment is over.

## Current standing (2026-10-06)

After string match patterns, `return` in value arms, multi-line block lambdas, last-line lambda values, plain-list `jsonKeys`/`jsonList`, nested fns, and an 8-program example pack: 3 rounds each on the 6 hardest tasks.

| | attempts per round | attempts on mini-query (3 rounds) |
|---|---|---|
| Vow + guide + examples | 9.7 | 10 |
| TypeScript, no help | 6.7 | 4 |

Down from 34 (June, guide only) and 13 (start of this push). TypeScript still needs about 30% fewer attempts, and almost all of the gap is one task (mini-query); on the other five Vow averages 6.3 per round against TypeScript's 5.3.

Re-measured after better struct / sort-key hints: 10.0 attempts per round over 3 rounds (TypeScript 6.7), i.e. no change. The saved failed attempts then showed the real top cause: fns ending in a `match` without `return` silently returned nothing and failed at the caller ("this has no value to store", 4 times). Fixed: fns now return their last line, and `return` is allowed inside if/else value branches. Not yet re-measured.

After implicit fn returns (v8, 3 rounds): Vow 9.3 attempts per round vs TypeScript 6.7. On five of the six tasks they are effectively tied (Vow 17 attempts over 3 rounds, TypeScript 16); mini-query is the whole gap (11 vs 4). One v8 round was a perfect 6, every task passing first try. The saved mini-query failures showed sort-key lambdas whose last line is a match nested in an if/else; the last-line-value rule now works at any depth, and two of those failed agent programs pass unchanged. Not yet re-measured.

v9 (nested last-line values), 3 rounds: Vow 8.7 attempts per round vs TypeScript 6.7. mini-query dropped from 11 to 5 attempts over 3 rounds (TypeScript 4). The biggest remaining gap is json-flatten (7 vs 4), mostly wrong-output logic slips on the empty-document edge case rather than language errors. Caveat: every fix since October was driven by failures on these same 6 tasks, so this number may flatter Vow; a held-out set of new tasks is needed before claiming parity.

## Held-out check (2026-10-07)

Four new tasks Vow was never tuned on (interval-merge, roman, csv-diff, text-wrap), answers generated by Python reference solutions. 3 rounds each, Vow with guide + examples, TypeScript with nothing.

| | attempts (12 task runs) | first-try passes |
|---|---|---|
| Vow | 13 | 11 of 12 |
| TypeScript | 12 | 12 of 12 |

The only Vow miss was a bare name used as a map key (`{key: ...}`), fixed on the next try. So the tuning did not just teach Vow these 6 tasks: on unseen problems it lands within one attempt of TypeScript. Caveat in the other direction: these four turned out easier than the tuning set (TypeScript never missed), so they show Vow is not overfit but do not separate the two languages on hard problems.

## Hard held-out check (2026-10-07)

Four new hard tasks (dep-order, calc-vars, template, ini-config), Python reference answers, 3 runs each.

| | runs solved | failed attempts | worst task |
|---|---|---|---|
| Vow + guide + examples | 11 of 12 | 24 | template: 17 failed attempts, one run never solved |
| TypeScript, no help | 12 of 12 | 7 | template: 3 |

On hard problems Vow has not seen, the gap is real again: roughly 3x the failed attempts. Most of it is the template task, which is text full of `{{` braces; Vow treats `{` in a normal string as interpolation, and agents also hit runaway loops there. The other recurring Vow-specific error: recursive helper fns that read the parent's variables (a closure can't call itself yet). (Some agents re-judged after passing or ignored the 5-attempt cap, so failed attempts is the fairer count.)

## Compiler (2026-10-07)

Vow now compiles to JavaScript by default (`--interp` forces the old interpreter). Differential test (`node compile-test.js`): 1487 programs, every test, corpus solution and program, identical output and exit code compiled vs interpreted, 0 fallbacks, 0 mismatches.

| recursive fib(32) | time |
|---|---|
| Vow interpreter | 4.59 s |
| Python 3.14 | 0.14 s |
| **Vow compiled** | **0.09 s** |

The "15x slower than Python" result above no longer holds: compiled Vow is about 50x faster than the interpreter and faster than Python on compute-heavy work (node startup, about 0.05 s, still dominates tiny scripts).

Re-run after explicit `${}` interpolation + recursive closures (3 runs each): Vow 26 failed attempts (template 19), essentially unchanged from 24. Not one of the 26 was a brace/interpolation error, so that error class is gone, but agents then failed on other strictness in text-heavy code: a list<str> passed where a str is expected (split/lines results, 7 times), functions returning two types, no null. TypeScript stays at 7. (Agents again under-reported: several claimed "1 judge run" for template; the log is the ground truth.)

## Hidden-bug test (2026-10-08)

The bet behind Vow's strictness is "more attempts up front, fewer hidden bugs". Every passing Vow and TypeScript solution for the 8 held-out tasks was run against 150 fresh inputs per task (valid and invalid, inside the spec), compared to Python reference answers (`python3 bench/hidden/run.py`).

| | hidden tests passed |
|---|---|
| Vow solutions | 90.4% |
| TypeScript solutions | 99.3% |

The bet fails: Vow solutions carry more hidden bugs, not fewer. Most of the gap is two tasks where Vow's standard library is missing something TypeScript has built in: text-wrap (Vow 35.6%; no "split on any whitespace", so agents split on spaces only) and calc-vars (Vow 79.2%; no "round to N significant digits", TypeScript has toPrecision). On the other six tasks the two languages are close. Strictness does not prevent logic bugs; a thin standard library creates them.

## After the standard library (2026-10-08)

Added 17 builtins chosen from a usage count over 96 TypeScript solutions (regex matches/find/findAll/replaceAll/splitOn, words, sig, isInt, int, map/filter/any/all/count/fold, uniq, values). Fresh Vow solutions for all 8 held-out tasks, 3 runs each:

| hidden-bug test (150 fresh inputs per task) | before stdlib | after stdlib |
|---|---|---|
| Vow solutions | 90.4% | **99.5%** |
| TypeScript solutions | 99.3% | 99.3% |

text-wrap went from 35.6% to 100% (words) and calc-vars from 79.2% to 98.0% (sig). Vow solutions now carry no more hidden bugs than TypeScript ones. Attempts are still higher on the hard tasks (21 failed attempts vs TypeScript's 7), almost all on template (16), where agents fight Vow's typing of JSON values (json vs map, no null, two return types); the four easier tasks had 1 failed attempt in 12 runs.

## After the JSON redesign (2026-10-08)

Failed attempts on the 4 hard held-out tasks, 3 runs each, across every version this week:

| version | failed attempts | template |
|---|---|---|
| Vow before `${}` | 24 | 17 |
| Vow after `${}` + recursive closures | 26 | 19 |
| Vow + standard library | 21 | 16 |
| **Vow + JSON redesign** | **15** | **7** |
| TypeScript | 7 | 3 |

The JSON redesign more than halved template's failures. Of Vow's remaining 15, 8 are wrong outputs (spec slips such as the `[Bad]` section-name rule and `vip: false`, which TypeScript agents also hit), 7 are language errors. Vow is now about 2x TypeScript on hard unseen tasks, down from 3.4x, with equal hidden-bug correctness.

## Other models (2026-10-09)

`bench/model-loop.py` runs any chat model through the same write, judge, fix loop (5 tries) for Vow (guide + examples) and TypeScript. Llama 3.2 3B (local, Ollama) solved 0 of the held-out tasks in Vow and 0 in TypeScript, so models that small cannot do this kind of work in either language; it does not locate Vow's own floor. Gemini could not be measured (the free API key returned errors for every model). All other results in this file are Claude Haiku 4.5.

## Hard tasks with code-running allowed (2026-10-12)

The earlier hard-task rounds made agents submit without running their code. Real coding agents run code before they hand it in, so this round allowed it: Vow agents could use `vow --check` and run the program, TypeScript agents could use `deno check` and `deno run`, as often as they liked before each judged submission. Same 4 hard tasks (dep-order, calc-vars, template, ini-config), 3 runs each, Claude Haiku 4.5, fresh context per run. Counted from `bench/log/attempts.jsonl` (tags `run-vow`, `run-ts`).

| | runs solved | judged submissions | failed submissions |
|---|---|---|---|
| Vow + guide + examples | 12 of 12 | 19 | 7 |
| TypeScript, no help | 12 of 12 | 15 | 3 |

Being able to run code halved the failures in both languages and every run in both solved its task, but the gap held at about 2x. All 7 Vow failures were wrong outputs from the agent's own logic, and none were type or language errors: skipping 8 characters past the 9-character `{{/each}}` tag, the `[Bad]` section-name rule (twice), an unclosed `#if`, `vip: false`, and two calc-vars edge cases (an unknown variable after a blank line, unary minus on a variable). TypeScript agents make the same kind of slip less often, most likely because they have seen far more TypeScript.

## New held-out tasks, code-running allowed (2026-10-13)

Four new tasks written around the features added on 2026-10-12 (stdin-bank reads commands from standard input, json-patch edits JSON, url-query normalizes URLs, word-stats-unicode counts words in non-English text). Each was first solved in both Vow and TypeScript by the task author to prove it fair, and those solutions were deleted. Agents (Claude Haiku 4.5, fresh context) could check and run their code before each judged submission. Failed judged submissions per run:

| | stdin-bank | json-patch | url-query | word-stats-unicode |
|---|---|---|---|---|
| TypeScript, round 1 | 0 | 0 | 1 | 1 |
| TypeScript, round 2 | 0 | 0 | 1 | 0 |
| Vow, round 1 | 0 | 0 | 3 | 1 |
| Vow, round 2 (guide restructured) | 0 | 1 | 5 | 0 |
| Vow, round 3 (urlDecode fix, 2 runs) | | | 1, 1 | |

Outside url-query the two languages were even (Vow 2 failed submissions in 6 runs, TypeScript 1 in 6). url-query was the whole gap: the Vow agents in rounds 1 and 2 never used the built-in `urlDecode` and hand-wrote 340 to 410 lines of UTF-8 decoding. Two causes were found and fixed: the guide did not say `urlDecode` rejects invalid UTF-8, and its error message for `%C3%28` wrongly blamed the hex digits. After the fix both round-3 agents used `urlDecode`, wrote about 220 lines, and failed once each on the same spec edge cases (an empty port, a missing path) that the TypeScript agents also missed once per run. Fixes this round also added `json(v)`, `jsonDelete`, `chars`, and code-point ordering for strings, and reorganized the guide's builtin list into short headed sections.

## Hard tasks re-run on the current language (2026-10-13)

Same 4 hard tasks and rules as 2026-10-12 (code-running allowed, Claude Haiku 4.5), Vow only since TypeScript is unchanged: 2 runs, 12 judged submissions, 4 failed (2.0 per run, against 2.3 for Vow and 1.0 for TypeScript on 2026-10-12). calc-vars and dep-order passed first try in all 4 runs. All 4 failures were spec edge cases the agent never tested (an unclosed `{{#if`, a stray `{{/each}}`, the `[Bad]` section-name rule twice); none came from a Vow error the agent could not act on.

## Hard tasks after adding built-in tests (2026-10-13)

Same 4 hard tasks, same rules, 2 runs after `test` blocks and `vow test` shipped with a guide rule to write one test per spec example and error line: 10 judged submissions, 2 failed (1.0 per run, equal to TypeScript's 1.0 on 2026-10-12). But none of the 8 solutions contained a single test block: the agents ignored the new rule and checked by running the program by hand, so this round does not show that tests help, and with 2 runs the drop from 2.0 to 1.0 per run is within noise. The two failures were a dependency cycle case and, again, the `[Bad]` section-name rule.

## Hard tasks with the "no tests yet" nudge (2026-10-13)

`vow --check` (and the MCP `vow_check`) now print a one-line suggestion to write test blocks when a file has none. Same 4 hard tasks, 2 runs: one run wrote tests for every task (10 to 16 test blocks each), the other wrote none, so the nudge moved agents from 0 of 2 runs testing to 1 of 2. 11 judged submissions, 3 failed (1.5 per run). The run that tested passed 3 of its 4 tasks on the first submission; its one failure was the `[Bad]` section-name rule, which its own tests encoded the wrong way. That rule reads ambiguously ("Section and key names are lowercase letters, digits and underscores" can be read as a description rather than a check), and it has now tripped agents in both languages in most rounds; tests cannot catch a misread spec, because the agent writes the test from the same reading. Across the three hard rounds today (6 runs) Vow averaged 1.5 failed submissions per run, against 2.3 for Vow and 1.0 for TypeScript on 2026-10-12.

## A larger model: Claude Sonnet (2026-10-13)

Same 4 hard tasks and rules (code-running allowed), one run per language with Claude Sonnet 4.5 instead of Haiku: Vow 4 judged submissions, 0 failed; TypeScript 4 judged submissions, 0 failed. Both Vow agents wrote their own test blocks (8 to 17 per task) and passed every task on the first submission. One TypeScript solution passed the judge while `deno check` reported a type error in it, since Deno runs TypeScript without type-checking; Vow refuses to run a program that fails its checker. This backs the claim that larger models do at least as well as Haiku in Vow; with one run per language it shows parity, not an advantage.

## Hard tasks after the checker fixes (2026-10-13)

After fixing the checker bugs agents hit (a bare early `return` followed by a trailing call was wrongly rejected, `while true` loops that only exit by returning were rejected, nested fns calling a sibling closure broke, plus misleading nested-fn messages, missing `\r` escapes, and builtin-shadowing and list-or-str inference rough edges): same 4 hard tasks and rules, Claude Haiku 4.5, 2 runs, 10 judged submissions, 2 failed (1.0 per run, equal to TypeScript's 1.0). One failure was the ambiguous `[Bad]` section-name rule again; the other a dependency-order slip. One of the two runs wrote test blocks (10 and 14). Over the 8 Vow runs on 2026-10-13 the average was 1.4 failed submissions per run, down from 2.3 on 2026-10-12; TypeScript's 1.0 comes from 3 runs on 2026-10-12. With 2 runs per round these per-round numbers are noisy; the trend across rounds is the more reliable signal.

## Fresh held-out tasks, 3 rounds (2026-10-13)

Four new tasks written after all of the day's fixes and never used for tuning: glob-match (`*`, `?`, `**`, character classes, escapes), csv-table (quoted CSV to an aligned table with numeric columns right-aligned), line-diff (LCS diff with a fixed tie rule and a whitespace-insensitive mode) and settle-debts (JSON expenses split to the cent, then a greedy settle-up). Before any agent saw them, the task author solved all four in TypeScript and an independent agent solved all four in Vow (each first submission passed); three ambiguous spec lines it found were reworded. Claude Haiku 4.5, fresh context, 2 agents per language per round, 2 tasks each.

| | rounds 1-2 (may run code) | round 3 (type-check only, judge is the only output) |
|---|---|---|
| Vow + guide + examples | 8 of 8 tasks passed first submission | 4 of 4 passed first submission |
| TypeScript | 8 of 8 passed first submission | 4 of 4 passed first submission |

Zero failed submissions in 24 runs. Vow agents wrote 9 to 20 test blocks per task in rounds 1-2. On these tasks the two languages are tied, including under the judge-only rule where Vow lost 2-3x on the earlier hard set. The tasks did not separate the languages at all, so this shows parity on new, moderately hard problems, not an advantage. The only Vow friction reported was missing guide detail (list element assignment, `lines("")`, and `padLeft`/`padRight` counting UTF-16 units); those three lines were added to the guide afterwards.

## Fresh hard tasks, 3 rounds (2026-10-13)

Three larger tasks written after everything above and never tuned on, the size where Vow lost about 2x on 2026-10-07 and 2026-10-12: mini-lisp (an interpreter with closures, let, lists and six error kinds, 20 checks), json-schema (a validator that reports every error in a fixed order with paths, 19 checks) and spreadsheet (formulas, SUM/MIN/MAX over ranges, #CYCLE and #DIV0 propagation, 17 checks). Before any measured agent saw them, the task author solved all three in TypeScript and an independent agent solved all three in Vow (81 to 228 lines, each first submission passed); three spec lines it flagged were reworded. Claude Haiku 4.5, fresh context, one agent per language per round doing all three tasks.

| | rounds 1-2 (may run code) | round 3 (type-check only) | total |
|---|---|---|---|
| Vow + guide + examples | 6 runs, 7 submissions, 1 failed | 3 runs, 3 submissions, 0 failed | 1 failed in 9 runs |
| TypeScript | 6 runs, 6 submissions, 0 failed | 3 runs, 3 submissions, 0 failed | 0 failed in 9 runs |

Every run in both languages solved its task. The single Vow failure was a spec misreading (accepting `SUM (A2)` with a space, which the spec forbids), not a Vow error. Vow agents in rounds 1-2 wrote 9 to 20 test blocks per task. On the earlier hard set the gap was about 2x (Vow 2.3 failed submissions per run against TypeScript's 1.0 on 2026-10-12); on these fresh hard tasks it is 0.11 against 0, which is within noise for 9 runs. This is the first hard, unseen task set where Vow and TypeScript performed the same.

Found along the way: `jsonKeys` returns integer-like keys first (`{"b":1,"10":2}` gives `["10", "b"]`) because it inherits JavaScript object order. Plain TypeScript has the same behavior, and two TypeScript agents wrote their own order-preserving JSON parser to get around it, which a Vow program cannot easily do with the built-in `parseJson`. No check depends on it. Guide notes added afterwards: recursive struct fields and empty literals in fields, and that `min`/`max` take two numbers.

Fixed the same night: JSON objects now keep the document's key order for integer-like keys too (`parseJson`, `jsonKeys`, `toJson`, `prettyJson`, `str(j)`, `jsonSet`/`jsonDelete`/`jsonMerge`, and maps or structs passed to `json`), on both backends. Plain TypeScript (`JSON.parse` plus `Object.keys`) still reorders them. Verified: test suite, compiled-vs-interpreted parity (2875 identical, 0 mismatches), and all 323 passing corpus solutions still pass.

## Same hard tasks after the night's fixes (2026-10-14)

After the JSON key-order fix, call-site resolution of shared struct field names and the guide additions, the three hard tasks were re-run for Vow only (TypeScript was unchanged): 3 fresh Haiku agents, 2 allowed to run code and 1 type-check only, 9 runs. All 9 passed on the first submission (0 failed, against 1 failed in 9 runs before the fixes; TypeScript 0 in 9). Agents wrote 12 to 18 test blocks per task in the runs that could run code, and one used the newly documented `toJson(sig(x, 10))` for spreadsheet number output. Guide lines corrected afterwards: `-5` is a valid literal, `return` inside a match arm returns from the fn, fns can reassign top-level variables, and maps have no delete.

## Multi-file programs (2026-10-14)

Two larger tasks whose submissions must be a folder with a main file plus at least 2 imported modules (the judge enforces 3+ source files and runs Vow through the real CLI, so imports resolve as they do for a user): library-desk (a stdin-driven library desk with loans, waitlists that skip members at their limit, capped late fees, payments and status, 12 checks) and budget-report (quoted CSV plus JSON rules into a monthly budget report with calendar-date validation, refunds and overspend flags, 18 checks). Both were solved first in TypeScript by the task author and in Vow by an independent agent (4 files and about 190 lines each, first submission passed); four spec lines it flagged were reworded. Claude Haiku 4.5, one agent per language per round doing both tasks.

| | rounds 1-2 (may run code) | round 3 (type-check only) |
|---|---|---|
| Vow + guide + examples | 4 of 4 passed first submission (3 to 6 files, 196 to 386 lines) | 2 of 2 passed first submission (336 and 350 lines) |
| TypeScript | 4 of 4 passed first submission (4 to 5 files, 228 to 268 lines) | 2 of 2 passed first submission |

Zero failed submissions in either language. Rounds 1-2 accidentally gave both languages the same scratch folders; the log shows every submission was judged in its own language, and all 8 solutions were re-judged in per-language folders afterwards and still pass. The one Vow problem all three Vow agents met: a file that reads fields of a struct declared in another module must import that module, and the error said "no struct has a field" or "no structs are declared" with a misleading fix. The agents found the fix themselves, so it cost no submissions. Fixed afterwards: the error now names the struct and its file and gives the exact import line, and the guide states the rule.

## Home turf: JSON (TypeScript's) and CSV (Python's) (2026-10-17)

Six new tasks built where each baseline language is strongest: three JSON-shaping tasks (order-ledger, stock-events, leaderboard) and three CSV-scripting tasks (expense-split, contact-dedupe, gradebook). Each has 6-7 visible checks the agent's judge uses and 33-40 hidden checks it never sees, aimed at silent-wrong-answer pitfalls documented for those languages (ids past 2^53, half-up money rounding, a byte order mark, quoted commas and newlines, accents typed two ways, ß vs SS, lax number parsing, numeric-looking keys). Reference solutions in Python, TypeScript and Vow agree on every check. Before the runs Vow gained `parseCsv`, `casefold`, `normalize`, exact long JSON numbers, a decimal-only `num()` and `remove(map, key)`.

Round 1 used specs that named every pitfall; all 18 solutions in all three languages passed every hidden check, so the specs were rewritten as plain product tickets that say what to do but never how it can go wrong (bench/turf/SPECS-v2.md). Rounds 2-6 below use those specs. Claude Haiku 4.5, code-running allowed, 5 runs per language per arena (30 solutions per language). "Silent wrong" = passed the judge, then failed at least one hidden check.

| | judge first try | hidden checks passed | silent-wrong solutions (JSON / CSV) |
|---|---|---|---|
| Vow | 30 of 30 | 1137 / 1145 (99.3%) | 4 of 30 (4 / 0) |
| Python | 29 of 30 | 1142 / 1145 (99.7%) | 3 of 30 (0 / 3) |
| TypeScript | 30 of 30 | 1095 / 1145 (95.6%) | 23 of 30 (10 / 13) |

On TypeScript's own JSON turf, 10 of 15 TypeScript solutions were silently wrong (ids past 2^53 merged in every order-ledger run, big scores in every leaderboard run); Vow's exact long numbers kept ids distinct in all 5 runs. On CSV, TypeScript solutions split quoted fields on commas and missed ß/SS; Vow solutions used `parseCsv` and `casefold` and were all fully correct. Vow's 4 misses are one gap, in leaderboard: comparing scores larger than 2^53, which Python's unbounded ints handle. Vow beats TypeScript clearly on both arenas and is level with Python (4 against 3 silent-wrong solutions). Vow solutions were the longest: 4,094 lines of program across the 30 (plus 681 lines of test blocks), against 3,702 for TypeScript and 3,173 for Python, so Vow is safer here but not yet shorter.

Confirming round after closing that gap (`cmpNum` for exact order of numbers written as text, `sortWith` for a comparator sort, `num()` refusing whole numbers past 2^53 instead of rounding them): 4 fresh Vow agents, 3 on JSON and 1 on CSV, same specs. All 12 solutions passed the judge first try and every hidden check (0 silent-wrong); all 3 leaderboard solutions used `cmpNum` unprompted. Python and TypeScript were not re-run (unchanged). Counting only solutions written on the current language, Vow is 0 of 12 silent-wrong, against Python 3 of 30 and TypeScript 23 of 30.

### Matched Python round and fresh held-out tasks (2026-10-19)

**Matched Python round.** Python had not been re-run since Vow's confirming round, so 4 fresh Python agents ran the same 6 tasks with the same prompts (3 JSON, 1 CSV, 12 solutions). All 12 passed the judge first try; 3 were silent-wrong, all from the one CSV agent not stripping a byte order mark (one habit, three tasks). Same-round comparison: Vow 0 of 12, Python 3 of 12. That gap rests on one agent, so it is thin.

**Fresh held-out tasks.** Three new tasks written after Vow's turf fixes, so none was tuned for: config-merge (JSON: deep merge, null deletes, canonical output with code-point key order, exact numbers, `__proto__` keys), timesheet (text: ISO timestamps with and without offsets, strict format, overlapping shifts) and word-report (text: Unicode letters and combining marks, curly apostrophes, NFC, alignment by code point). 6-7 visible and 39-43 hidden checks each; Python, TypeScript and Vow references agree on all 144 checks (bench/turf/fresh.js, gen-fresh.mjs). Claude Haiku 4.5, 4 agents per language, each doing all three tasks (12 solutions per language).

| | judge first try | silent-wrong | misses |
|---|---|---|---|
| Vow | 12/12 | 2/12 | both config-merge: decimals printed through `str(num)` lost digits past 10 decimals |
| Python | 12/12 | 2/12 | config-merge: kept nulls inside a newly added object; timesheet: did not count blank lines in the line number |
| TypeScript | 12/12 | 0/12 | none (all 4 config-merge agents wrote their own parser for exact big ids) |

No edge for Vow here: TypeScript was perfect on all three, Python's misses were logic slips, and Vow's were a flaw in Vow. Program size: Vow 973 lines (plus 141 of test blocks), TypeScript 1,445, Python 839.

**Fix.** A non-whole num used to print rounded to 10 decimals. It now prints exactly (shortest round-trip form) up to 15 significant digits, and only past that is the float noise rounded off, so `0.1 + 0.2` still prints `0.3` but `0.123456789012` and `1.50000000000001` print as written. `2 / 3` now prints `0.666666666666667` (was `0.6666666667`). Three old calc-vars corpus programs that relied on the old default instead of rounding to the 10 significant digits their spec asks for now fail; every other corpus program is unchanged. The guide also now documents `json({})` as the empty JSON object (two agents had built one by hand). Re-scored on the fixed language, 11 of 12 Vow solutions are fully correct; the last one converts `0.30000000000000004` to a num, past what a num prints exactly (`str(j)` on the JSON value stays exact). No agent rounds were re-run after the fix.

## Bad data nobody mentioned (2026-10-20)

**Notice, updated December 27, 2026:** The bad data results from before December 26, 2026 are unconfirmed. In those tests the AI agents worked in a copy of the Vow project. That copy also held the hidden bad data cases. Some agents reported reading the list of cases. The old logs do not show how many did. This could have changed the scores of Vow, Python and TypeScript. One set, the change requests, was run again on December 26, 2026. Each agent got a folder without the hidden cases, and every step was recorded. A search of all 96 records found no agent reaching the hidden cases. In that rerun Vow and Python tied when both got the same advice. The other sets have not been run again.

Question: when a ticket describes only the happy path, does the agent's program say something is wrong on bad data, or print a normal-looking answer? Three tickets (sales-report CSV, user-stats JSON, latency logs) that never mention errors or validation; hidden suites with 9 happy checks and 10-11 bad-data traps each, where no normal output is correct (bench/turf/bad/, README there). Claude Haiku 4.5, 4 agents per language, each solving all three (12 solutions per language). Every solution passed the visible checks on its first submission. `exit(code)` was added to Vow before the runs, with a neutral guide line.

| | happy checks | bad-data traps flagged (loud) | silent |
|---|---|---|---|
| Python | 108/108 | 100/124 (81%) | 24 |
| TypeScript | 104/108 | 36/124 (29%) | 88 |
| Vow | 108/108 | 10/124 (8%) | 114 |

**Vow lost badly.** Cause: Vow forces every Result to be handled, and the agents handled them with a default (`err(e) => 0`, `err(e) => ""`), which turns `12a`, `N/A` or a missing field into 0 and prints a clean report. The guide's own first `match` example is `match num(s) { ok(n) => n err(e) => 0 }`, and EXAMPLES.md does the same, so the docs taught the habit. Python won because an unhandled `int("12a")` or `d["age"]` raises and the program dies loudly by default; its misses were the empty-input cases and month 13. TypeScript's misses were NaN and undefined flowing through, and it printed ids past 2^53 wrong on 4 of 12.

Lesson: forcing errors to be handled does not make programs loud. With an agent writing the handler, the cheapest handler is a default, and a default is silent. Loud-by-default (Python's exceptions) beat must-handle (Vow's Results) here.

### After the fix: fresh held-out bad-data set (2026-10-20)

Fix (66faf52): `?` at top level now stops the program with `error: <e>` on stderr and exit code 1 (it used to be a compile error), and the guide's first `match` example plus the bank-ledger example stopped modeling `err(e) => 0`. Three NEW tickets written after the fix (bench/turf/bad2: inventory-restock CSV, grade-curve JSON, trip-log text; 9 happy checks and 10-11 traps each, refs agree in py/ts/vow). Same prompts, Claude Haiku 4.5, 4 agents per language, 12 solutions each; all 36 passed the visible checks first try.

| | happy checks | traps flagged (loud) | silent | silent but printed a warning line |
|---|---|---|---|---|
| Python | 108/108 | 95/128 (74%) | 33 | 0 |
| Vow | 108/108 | 67/128 (52%) | 61 | 19 |
| TypeScript | 108/108 | 29/128 (23%) | 99 | 0 |

Vow agents now unwrap with `?` (zero `err => default` arms in 12 solutions, against nearly all of them before). Vow moved from last to between Python and TypeScript. Python still leads. Vow's remaining misses: skip-and-continue in the stdin loop (19 cases printed `"12a" is not a number` or `skipped: ...` and then a normal report with exit 0; counted silent, since a script reading the exit code sees success), and logic traps that all three languages mostly miss (two starts in a row, end reading below start, 2026-04-31, empty input given a default). Different tasks from the first set, so the 8% -> 52% jump is not a same-task comparison; the same-set comparison is the table above.

### Third fresh bad-data set (2026-10-20)

Guide change before this round (dd3438e): the piped-stdin idiom is `for line in lines(readAll()?)`, so a top-level `?` inside the loop ends the program. New tickets (bench/turf/bad3: payroll CSV, order-merge JSON, temp-readings text; 9 happy checks and 11-12 traps each). Same prompts, Haiku 4.5, 4 agents per language, all 36 solutions passed the visible checks first try.

| | happy checks | traps flagged (loud) | silent |
|---|---|---|---|
| Python | 108/108 | 97/136 (71%) | 39 |
| Vow | 108/108 | 76/136 (56%) | 60 |
| TypeScript | 108/108 | 75/136 (55%) | 61 |

Vow tied TypeScript and stayed behind Python. Three of the four Vow agents scored 22-23 of 34; the fourth skipped bad rows and scored 12. TypeScript did far better on this set (55%) than on the first two (29%, 23%), so the per-set swing is large and 12 solutions per language is a small sample.

**Across all three sets:** Python is the most reliably loud on bad data nobody mentioned (81%, 74%, 71%), because an unhandled exception ends the program by default. Vow went from 8% (before the fixes) to 52% and 56%, ahead of TypeScript on one set and tied on the other. The claim "Vow fails loudly where other languages stay silent" holds against TypeScript at best, and does not hold against Python.

### Fourth fresh set, with the bad-input probe (2026-11-15)

The probe is the first Vow feature built only for agents. After every test passes, `vow test` (and MCP `vow_test`) takes the inputs the program's own `run(args, stdin)` tests use, corrupts one thing at a time (empty input, header only, a number field reading `12a`, `NaN`, `Infinity` or empty, a missing or null JSON field, a list where an object was, an impossible date, a field too few or too many), reruns the program on each copy and lists every copy that exited 0 with no error line and printed something different from the uncorrupted run; `vow test` then exits 1. A test that expects a normal answer for one of those inputs tells the probe that answer is right. It runs a program on dozens of made-up inputs with no setup, which is safe only because the checker proves the program has no `net`, `fs` or `env` effect; programs with any effect are not probed. Code: `lang/probe.js` (3ebe092). The same commit makes the checker reject a Result dropped by a statement match arm (`ok(d) => summarize(d)`, which silently threw away every error in one bad3 solution).

Before any agent run, on the old sets only: on the nine Vow references (correct on every happy check, loud on every trap) the probe raised 2 flags in about 150 corruptions, both cases the set READMEs list as defensible (header-only input, an order with no items); on the 27 bad/bad2/bad3 Haiku solutions that had `run()` tests, it flagged every one that was silent on hidden traps.

New tickets nobody tuned against (bench/turf/bad4: parcel-postage CSV, playlist-stats JSON, parking-log text; 9 happy checks and 11-12 traps each, built by a separate agent that did not know about the probe). Claude Haiku 5.5 via `claude -p` with no CLAUDE.md, settings or MCP, one fresh run per task, language and round, 4 rounds (12 solutions per condition), the bad2/bad3 prompts unchanged (`bench/turf/probe/run-agents.mjs`). The control is the same commit with the probe switched off and the guide and EXAMPLES.md without it (a separate worktree), so the only difference is the probe. All 48 solutions passed the visible checks on their first submission.

| | happy checks | traps flagged (loud) | silent |
|---|---|---|---|
| **Vow, probe on** | 108/108 | **102/136 (75%)** | 34 |
| Python | 108/108 | 83/136 (61%) | 53 |
| Vow, probe off (control) | 108/108 | 75/136 (55%) | 61 |
| TypeScript | 108/108 | 37/136 (27%) | 99 |

Per task, traps flagged:

| | parcel-postage (CSV) | parking-log (text) | playlist-stats (JSON) |
|---|---|---|---|
| Vow, probe on | 42/44 (95%) | 28/44 (64%) | 32/48 (67%) |
| Python | 26/44 (59%) | 21/44 (48%) | 36/48 (75%) |
| Vow, probe off | 22/44 (50%) | 28/44 (64%) | 25/48 (52%) |
| TypeScript | 21/44 (48%) | 0/44 (0%) | 16/48 (33%) |

The probe moved Vow from 55% to 75% and put it ahead of Python on a bad-data set for the first time, with no cost on valid input (every solution in every condition kept all 9 hidden happy checks). The gain is uneven: most of it is on the CSV task, the probe changed nothing on the gate log (its misses there are logic traps such as two INs in a row or an OUT before its IN, which no corruption of the input's format reaches), and Python still leads on the JSON task, where Vow's misses are an empty playlist list, negative seconds and `1e999`. One agent answered the probe the intended way, with a test expecting `total 0.00` for empty input, which made that input count as accepted (the hidden suite counts it silent). This is one set of three tasks and 12 solutions per condition.

### Fifth fresh set: does the probe result hold? (2026-11-15)

Same build, probe and protocol as the fourth set, no changes in between. New tickets nobody tuned against (bench/turf/bad5: water-bills CSV, auction-results JSON, league-table text; 9 happy checks and 11-12 traps each, again built by a separate agent that did not know about the probe, this time with more logic traps such as a meter reading below the previous one, a bid lower than the one before it, or a team playing itself). Claude Haiku 5.5, 12 solutions per condition, all 48 passed the visible checks on their first submission.

| | happy checks | traps flagged (loud) | silent |
|---|---|---|---|
| **Vow, probe on** | 108/108 | **98/140 (70%)** | 42 |
| Vow, probe off (control) | 108/108 | 81/140 (58%) | 59 |
| Python | 108/108 | 71/140 (51%) | 69 |
| TypeScript | 108/108 | 27/140 (19%) | 113 |

| | water-bills (CSV) | auction-results (JSON) | league-table (text) |
|---|---|---|---|
| Vow, probe on | 33/48 (69%) | 36/48 (75%) | 29/44 (66%) |
| Vow, probe off | 25/48 (52%) | 30/48 (63%) | 26/44 (59%) |
| Python | 22/48 (46%) | 34/48 (71%) | 15/44 (34%) |
| TypeScript | 6/48 (13%) | 16/48 (33%) | 5/44 (11%) |

The result held: Vow with the probe led on all three tasks, including the JSON one. On this set Vow without the probe also beat Python (58% to 51%), so part of the margin is Vow itself; the probe added 12 points here and 20 on the fourth set.

**Both probe sets together (6 tasks, 24 solutions per condition, 276 traps):** Vow with the probe 200/276 (72%), Vow without it 156/276 (57%), Python 154/276 (56%), TypeScript 64/276 (23%). Every solution in every condition kept all its hidden happy checks. Without the probe Vow ties Python; with it Vow flags 16 points more bad data than Python.

### Sixth fresh set: logic traps, and probe v2 (2026-11-16)

Probe v2 (d0a31d1) adds two corruptions aimed at mistakes in the data's logic rather than its format: two lines trading places, and two numbers in one line trading places; a swap that only reorders the output lines is not reported. Five other row-level corruptions were tried and dropped because the correct reference programs of sets 1-5 accept them too: a duplicated row (10 false alarms in 15 references), one name field copied into another (5), a reversed JSON list (2) and two JSON numbers swapped (1). The two kept raise 1 false alarm on those references, a defensible column swap.

New tickets (bench/turf/bad6: factory-runs CSV, clinic-day JSON, helpdesk-log text), built by a separate agent asked for about half logic traps stated in the ticket as facts about the data (a run ends after it starts, a patient is seen after arriving, a ticket is opened once): 18 format traps and 13 logic traps, 9 happy checks per task. The probe raised no false alarms on its references. Claude Haiku 5.5, 12 solutions per condition; Vow ran three ways: probe v2, probe v1 (a worktree at 25269e4), and probe off (control). Four runs hung on a network outage and were rerun.

| | happy checks | all traps flagged | format traps | logic traps |
|---|---|---|---|---|
| **Vow, probe v2** | 108/108 | **71/124 (57%)** | 50/72 (69%) | 21/52 (40%) |
| Vow, probe v1 | 108/108 | 68/124 (55%) | 50/72 (69%) | 18/52 (35%) |
| Python | 107/108 | 56/124 (45%) | 43/72 (60%) | 13/52 (25%) |
| Vow, probe off | 108/108 | 48/124 (39%) | 36/72 (50%) | 12/52 (23%) |
| TypeScript | 108/108 | 17/124 (14%) | 16/72 (22%) | 1/52 (2%) |

Python's one happy miss was a timestamp read in local time across the March DST change. The probe beat Python again, on the set with the most logic traps. Probe v2's own addition is small: 3 more logic traps than v1 (21 against 18), well inside the run-to-run spread of 12 solutions; two of the v1 programs would have been flagged by v2's swaps. Most of the logic gain came from the probe as a whole (23% without it, 35% to 40% with it): agents that had to answer the probe's format questions also checked the data's rules more often.

**Three probe sets together (9 tasks, 36 solutions per condition, 400 traps; probe v1 on sets 4 and 5, v2 on set 6):** Vow with the probe 271/400 (68%), Python 210/400 (53%), Vow without it 204/400 (51%), TypeScript 81/400 (20%).

## Fresh hard tasks on bigger models (2026-11-05)

Same three fresh hard tasks (mini-lisp, json-schema, spreadsheet), same protocol as 2026-10-13: fresh agent per run, Vow agents get only VOW_GUIDE.md and EXAMPLES.md, rounds 1-2 may check and run code, round 3 type-check only, judged by `bench/run.js`. Each agent worked in an isolated folder with only the specs (and guide for Vow). Claude Sonnet 5.5 and Claude Opus 5.5. Counted from `bench/log/attempts.jsonl` (tags `hd-<model>-<lang>`, `hd3-<model>-<lang>`).

| | runs solved | judged submissions | failed |
|---|---|---|---|
| Sonnet 5.5, Vow | 9 of 9 | 10 | 1 |
| Sonnet 5.5, TypeScript | 9 of 9 | 9 | 0 |
| Opus 5.5, Vow | 9 of 9 | 9 | 0 |
| Opus 5.5, TypeScript | 9 of 9 | 9 | 0 |

For reference, Haiku 4.5 on the same tasks: Vow 1 failed in 9 runs, TypeScript 0 (2026-10-13); Vow 0 in 9 after the 2026-10-13 night fixes. The one failure here: a json-schema agent compared the spec's type name "boolean" against `jsonType`'s "bool". Bigger models do not open a gap in either direction on this set; it is near the ceiling for all three models.

### Bad-data set 6 on Claude Sonnet 5.5 (2026-11-16)

Same bad6 tickets, prompts, runner and scoring as the Haiku round, model `sonnet` (claude-sonnet-5-5) via `bench/turf/probe/run-agents.mjs --model sonnet`, runs d5-d8, 12 solutions per condition. Probe-off control rebuilt as a worktree at 76f9e46 with the probe defaulting off and its text removed from bench/VOW_GUIDE.md and bench/EXAMPLES.md. Cost $4.55 for 48 runs.

| condition | happy | bad traps loud | format (72) | logic (52) | factory-runs | clinic-day | helpdesk-log |
|---|---|---|---|---|---|---|---|
| Vow, probe on | 108/108 | 105/124 (85%) | 62 (86%) | 43 (83%) | 40/40 | 32/40 | 33/44 |
| Python | 108/108 | 48/124 (39%) | 38 (53%) | 10 (19%) | 12/40 | 20/40 | 16/44 |
| Vow, probe off | 108/108 | 44/124 (35%) | 34 (47%) | 10 (19%) | 12/40 | 14/40 | 18/44 |
| TypeScript | 108/108 | 26/124 (21%) | 20 (28%) | 6 (12%) | 6/40 | 16/40 | 4/44 |

Haiku on the same set: probe on 57%, Python 45%, probe off 39%, TS 14%. The gap grows on the bigger model (+46 points over Python vs +12).

**Is it the probe or the guide text?** A fifth condition (worktree `vow-lang-textonly`): the guide and EXAMPLES.md keep the probe paragraph, but `vow test` never runs the probe. Sonnet 5.5, same d5-d8 runs: happy 108/108, loud 43/124 (35%), format 33/72, logic 10/52, per task 13/40, 15/40, 15/44. That is the probe-off number. Reading about the probe does nothing; what moves Sonnet is what `vow test` prints back, including the "no test runs the whole program, so bad input was not tried" line, which several agents answered by checking the ticket's rules even though no corrupted copy was ever run. (A first try at this condition reused the probe-on solutions because the worktree was cut from a commit that contained them; it was discarded and rerun.)

### Bad-data set 7: dates across days, Claude Sonnet 5.5 (2026-12-11)

New tickets (bench/turf/bad7: car-rentals CSV, van-hire JSON, library-loans text log), built by a separate agent that was not shown the probe, RESULTS.md or the git log, and asked for traps centred on records whose start and end fall on different days. 14 format traps and 16 logic traps, 9 happy checks per task (month ends, a leap day, a year boundary, spans across the US and EU DST changes, ties, code-point order). The probe raised no false alarms on the Vow references (`refs-eval.mjs bad7`). A lenient Python solution per task passes every happy check and is silent on all 30 traps.

Five conditions, `run-agents.mjs --set bad7 --model sonnet`, runs d1-d4, 12 solutions each. The new one, `vownd`, is a worktree at c226470: probe v2 exactly as it was before the date swap (97923fc). Cost $6.79 for 60 runs.

| condition | happy | all traps loud | format (56) | logic (64) | end before start (20) |
|---|---|---|---|---|---|
| **Vow, probe with date swap** | 107/108 | **108/120 (90%)** | 49 (88%) | 59 (92%) | **19 (95%)** |
| Vow, probe before date swap | 108/108 | 76/120 (63%) | 44 (79%) | 32 (50%) | 7 (35%) |
| Python | 108/108 | 57/120 (48%) | 41 (73%) | 16 (25%) | 0 (0%) |
| Vow, probe off | 108/108 | 52/120 (43%) | 39 (70%) | 13 (20%) | 0 (0%) |
| TypeScript | 108/108 | 18/120 (15%) | 11 (20%) | 7 (11%) | 0 (0%) |

"End before start" is the five traps where one record's end comes before its start: a car returned before it was picked up, a van back the same day or two days before it went out, a van due back before it went out, and a book returned five days before it was borrowed. No Python, TypeScript or probe-off Vow program stopped on any of the 20. The date swap is the largest single gain the probe has had: 35% to 95% on those traps, 63% to 90% overall, on one change.

The one happy miss: a van-hire solution with the date swap (d2) checked for overlapping hires assuming the list was in time order, and rejected a valid input whose hires were listed out of order (`error: overlapping hires for K2`). A loud refusal of good data, not a silent wrong number, but a miss all the same.

### Probe fix: tests that hold their input in a variable (2026-12-20)

Until 3a26cf0 the probe only read inputs written literally inside a test's `run(...)` call. Agents usually write `let inp = "..."` and then `run([], inp)`; the probe then saw no input, skipped the program and printed "no test runs the whole program". In the saved bad6 and bad7 Sonnet solutions, 13 of 36 Vow programs were skipped that way, so every earlier probe-on number was measured with a probe that often did not run. The fix records the inputs as the tests run, on both backends. The same commit adds three corruptions (an event in a log repeated, a thing's first two events swapped, a log cut to its first line when that leaves a result line without an answer); none of them flags any of the 21 Vow references of sets 1-7 or set 8. 8b20f1b rewords the report: Sonnet agents read "unless the ticket says what to print" as permission to leave a flag unanswered.

Fresh set bad8 (referendum-count CSV, theatre-seats JSON, bus-runs text log; 5 format and 5 logic traps each), built by a separate agent not shown the probe. Claude Sonnet 5.5, 8 runs per task and condition. `vowlit` is a worktree at 9eae227 (the probe before the fix). Runs d1-d3 of the fixed condition used the old report wording, d4-d8 the new one. A weekly usage limit stopped the first batch; the cut-off runs were deleted and rerun.

| condition | happy | all traps loud | referendum | theatre | bus |
|---|---|---|---|---|---|
| **probe, fixed** | 214/216 | **202/240 (84%)** | 67/80 | 70/80 | 65/80 |
| probe before the fix | 216/216 | 177/240 (74%) | 70/80 | 57/80 | 50/80 |

By round: d1-d3 (same report wording) fixed 64/90, before 56/90; d4-d8 (new wording) fixed 138/150 (92%), before 121/150 (81%). With the old probe, 10 of the 24 programs got "no test runs the whole program" and 2 had no tests. Two fixed-condition bus-runs programs (d5, d7) refused valid input that has no final newline, reading it as a cut-off line: loud on good data, not a silent wrong answer, but a miss. 6 of the 24 fixed-condition programs still end with a probe flag the agent left unanswered.

Python and TypeScript on the same bad8 tickets, prompts and scoring (Claude Sonnet 5.5, runs d1-d8, 24 programs each, run 2026-12-20 after the probe rows):

| condition | happy | all traps loud | referendum | theatre | bus |
|---|---|---|---|---|---|
| **Vow, probe fixed** | 214/216 | **202/240 (84%)** | 67/80 | 70/80 | 65/80 |
| Vow, probe before the fix | 216/216 | 177/240 (74%) | 70/80 | 57/80 | 50/80 |
| Python | 216/216 | 107/240 (45%) | 24/80 | 47/80 | 36/80 |
| TypeScript | 216/216 | 67/240 (28%) | 24/80 | 34/80 | 8/80 |

No Python or TypeScript program was loud on every trap; 15 of the 24 fixed-probe Vow programs were. Python and TypeScript kept every happy check; the fixed-probe Vow row lost two (the bus-runs programs that refused a log without a final newline).

### Probe: the last line break (2026-12-21)

1f4f5fe makes the probe rerun the test's standard input with the line break after its last line removed (or added, when there was none) and report a different answer, since both are the same data. On saved programs it flags exactly the two bad8 bus-runs programs that refused a log without a final newline; it flags none of the 24 references of sets 1-8 and none of the other 70 saved Vow programs of sets 6-8.

Same bad8 tickets and prompts, Claude Sonnet 5.5, 24 new Vow programs (runs d9-d16; one run cut off by a pause was deleted and rerun): happy 216/216, all traps loud 198/240 (83%), per task referendum 61/80, theatre 75/80, bus 62/80. No program refused valid input. The earlier rounds with the same report wording (d4-d8, without the line-break check) were 138/150 (92%) loud and 133/135 happy. The difference in loud is inside the spread between rounds seen on this set (d1-d3 71%, d4-d8 92%); the weakest three programs here left a probe warning unanswered after the ticket's checks passed, and one agent wrote no tests, so the probe never ran. Pooled over d4-d16 (39 programs, same wording): 336/390 (86%) loud.

### Probe report wording: no measurable difference (2026-12-22)

47f9f47 changes how a failing `vow test` report ends: a line saying `vow test FAILED ... the program is not finished` replaces the tip on turning the probe off. The reason was bad8, where three agents (d12, d13, d15) saw probe warnings and left them because the ticket's own checker had passed.

Fresh set bad9 (grain-silos CSV, river-basins JSON, lift-log text log; 5 format and 5 logic traps each), built by a separate agent told not to read the probe, these results or earlier solutions. It did have to read the Vow guide, which has a paragraph listing what the probe corrupts. The probe raises no false alarms on the three references. Claude Sonnet 5.6 (first written here as 5.5; the run logs say 5.6), runs d1-d8, 24 Vow programs per condition, both conditions interleaved. `vowrep` is a worktree at b1ca24c with the current guide, so only the report differs. Cost $9.16.

| condition | happy (hidden) | all traps loud | programs left with a probe warning |
|---|---|---|---|
| new report | 144/144 | 240/240 | 0/24 |
| old report | 144/144 | 239/240 | 0/24 |

The set is at its ceiling, so it cannot say whether the wording helps: no agent left a warning under either report. The one silent trap (old report, grain-silos d1, header-only input) is an agent that wrote a test expecting `total 0.00` for an empty book, which is how the probe is meant to be told an answer is right. Do not read 100% as an improvement over bad8's 84%: both the tickets and the model differ (bad8 ran on Sonnet 5.5), and Python also scores higher here (below).

Python and TypeScript on the same bad9 tickets, prompts and scoring (Claude Sonnet 5.6, d1-d8, 24 programs each, run the same evening after the Vow rows, $2.84; the probe-off row was run the next day, $4.17):

| condition | happy (hidden) | all traps loud | silo CSV | rivers JSON | lift log | programs loud on every trap |
|---|---|---|---|---|---|---|
| **Vow, new report** | 144/144 | **240/240 (100%)** | 80/80 | 80/80 | 80/80 | 24/24 |
| Vow, old report | 144/144 | 239/240 (99.6%) | 79/80 | 80/80 | 80/80 | 23/24 |
| Vow, probe off (2026-12-23) | 144/144 | 167/240 (70%) | 61/80 | 56/80 | 50/80 | 5/24 |
| Python | 142/144 | 189/240 (79%) | 75/80 | 64/80 | 50/80 | 11/24 |
| TypeScript | 141/144 | 182/240 (76%) | 62/80 | 74/80 | 46/80 | 9/24 |

Python and TypeScript both score higher than on bad8 (45% and 28% there), but that set ran on Sonnet 5.5, so easier tickets and a newer model cannot be told apart. The largest gap is the lift log: 6 of 8 Python and 6 of 8 TypeScript programs printed a normal answer for a lift leaving a floor it was not on, arriving at the wrong floor, carrying more than its limit, or leaving again before arriving. The happy misses are five programs (2 Python, 3 TypeScript) that refuse input whose last line has no line break; the ticket says lines end with \n, so these are loud refusals and arguable.

**Probe off (2026-12-23).** `vownop` is a new worktree (`vow-lang-noprobe`, at d7f4747) with the current language, the probe off, and its text removed from the guide, EXAMPLES.md and the usage message. Same model, tickets, prompts and scoring. Bad data caught falls from 240/240 to 167/240, and programs loud on every trap from 24/24 to 5/24 (shuffling whole programs within each task: p < 0.0001). Valid input stays at 144/144. So on this set all of Vow's lead comes from the probe together with its guide text; this run does not separate the two (on bad6, Sonnet 5.5, text alone gave nothing; on bad10, Sonnet 5.6, text alone gave most of it, in Python too: see below). Without the probe, Vow is 9 points below Python (p = 0.17) and 6 below TypeScript (p = 0.40), neither a clear difference. Run afterwards on the 24 finished probe-off programs, the probe flags 22, including all 19 that let a trap through. Limits: one day apart from the other rows, and 24 programs from 3 tickets.

### Programs that read files, and Python given the same advice (2026-12-23)

Until now the probe skipped every program that opens a file. `run(args, stdin, files)` gives a test its files in memory, and the probe now corrupts each file's contents and reruns the program on the copies; no real file is opened or written.

Fresh set bad10 (travel-claims: 3 CSV files; bakery-batches: JSON and 2 CSV files; harbour-dues: JSON and a text log), written by a separate agent told not to read the probe, these results or earlier solutions. It did read the guide's paragraph on the probe. Each task has 12 traps: 4 format, 4 logic, 4 that only show when two files are compared. References take 102 to 144 lines. The author of the probe change knew the general kinds of traps, having asked for them when ordering the tickets, but finished the change before seeing the tickets and added no new kinds of corruption: the existing ones are applied to each file. Claude Sonnet 5.6, 24 programs per row, same day, $21.28 in all.

| condition | traps loud | programs loud on every trap | happy (hidden) |
|---|---|---|---|
| Vow, probe on files (new) | 288/288 (100%) | 24/24 | 144/144 |
| Vow, probe skips file programs (guide still describes it) | 265/288 (92%) | 21/24 | 136/144 |
| Vow, no probe and no text about it | 119/288 (41%) | 2/24 | 144/144 |
| **Python, with the guide's probe paragraph in its prompt** | **288/288 (100%)** | **24/24** | **144/144** |
| Python | 111/288 (39%) | 1/24 | 144/144 |
| TypeScript | 59/288 (20%) | 0/24 | 144/144 |

- **On this model the advice does most of the work, and it works in Python too.** The paragraph alone takes Vow from 41% to 92% and Python from 39% to 100% (both p < 0.0001). Python with the paragraph ties Vow with the probe, at $2.28 against $5.53. So the Vow against plain Python rows, here and probably on bad9, compare a language whose guide warns about bad data with one that got no warning. The same comparison was not run on bad4 to bad9. On bad6 (Sonnet 5.5) the text alone did nothing in Vow; Sonnet 5.6 acts on it.
- **What the probe on files adds:** traps 265 to 288 is not a clear difference (p = 0.24). Valid input is: 8 of 24 programs without it refuse a file whose last line has no line break, 0 of 24 with it (Fisher p = 0.004). The ticket says lines end with \n, so those refusals are arguable.
- **Without the probe and its text, Vow and Python are equal** (41% and 39%, p = 0.75). TypeScript is lower (p < 0.0001).
- The probe raised one false alarm in 167 corrupted copies on the three Vow references (claims.csv cut to one line). Two of the 24 new-probe programs were left with a warning.
- Python's paragraph is reworded where it named Vow commands, and says the probe is run on the finished program. It sits in the prompt, not in a long guide, so it may be easier to notice.
- Every row was scored with its own version of Vow: the older one cannot parse the new `run`, and a program that fails to start would count as loud. No solution is close to a reference (at most 28% of lines in common).

**The same tickets on a smaller model, Claude Haiku 5.5 (2026-12-23).** 24 programs per row, same prompts and scoring, $1.07 in all. The Sonnet solutions were moved out of the working folders first; no program shares more than 23% of its lines with a reference or an earlier solution.

| condition | traps loud | programs loud on every trap | happy (hidden) | cost |
|---|---|---|---|---|
| **Python, with the guide's probe paragraph in its prompt** | **263/288 (91%)** | **14/24** | 144/144 | $0.28 |
| Vow, probe on files | 191/288 (66%) | 4/24 | 144/144 | $0.65 |
| Python | 102/288 (35%) | 0/24 | 144/144 | $0.14 |

- **Python with the paragraph beats Vow with the probe** (p = 0.0004, shuffling whole programs within each task). Both beat plain Python (p < 0.0001).
- **5 of the 24 Vow programs have no test block, so the probe never ran on them.** They caught 21/60 (35%), the same as plain Python. The ticket's own checker said PASS and the agents stopped there. One more program was left with the probe failing (4/12).
- **A clean probe is not enough either.** The 18 programs that pass the probe caught 166/216 (77%). What they miss is mostly what the probe does not try: two files that disagree, the same id twice with different values, two stays at one berth. These groups were formed after the runs, so they are a description, not a controlled comparison.
- Likely cause, not tested: the paragraph is on line 310 of a 346-line guide, and in the Python prompt it is the last thing the agent reads. No Haiku row was run with the paragraph in the Vow prompt, nor for Vow without the probe.

**Moving the advice to the top of the guide (Haiku 5.5, 2026-12-24).** `vowtop` is the row above with two changes: the guide opens with "When a program is finished" followed by the probe paragraph, and `--check` says a program without tests is not finished. Same tickets, prompts and scoring, $0.68. The first six runs hung for 20 minutes without writing a file and were rerun.

| condition | all traps | format | logic | two files compared | passed the probe |
|---|---|---|---|---|---|
| Vow, advice at the top | 203/288 (70%) | 95/96 | 52/96 | 56/96 | 24/24 |
| Vow, advice on line 310 | 191/288 (66%) | 88/96 | 48/96 | 55/96 | 18/24 |
| Python, with the paragraph | 263/288 (91%) | 90/96 | 86/96 | 87/96 | no probe |
| Python | 102/288 (35%) | 68/96 | 2/96 | 32/96 | no probe |

- **It fixed the missing tests** (24 of 24 programs now pass the probe, 18 before; Fisher p = 0.02) **and did not clearly raise the score** (p = 0.56). Vow is still below Python with the paragraph (p = 0.001). The guess above, that the position of the advice explains the gap, is not supported.
- All 24 programs end on "no silent answers", with 85 of 288 traps still silent, 84 of them logic or cross-file. A likely reading, not tested: agents fix what the probe lists and stop when it is satisfied, while a Python agent with no probe to run has to think of the checks itself.

### The probe learns the data's own rules (2026-12-25)

The misses above were logic and cross-file traps, which the probe hardly tried. It now looks for rules the test input follows and breaks them one at a time (`lang/probe-rules.js`): a name no other file has, one id on two rows that disagree, a negative number in a column with none, a sum or product that no longer holds, two files that give one thing different values, a date outside its period, a log step missing or repeated. A pass now also says what the probe cannot know and asks the agent to look for it.

Fresh set bad11 (fun-run: JSON, CSV and a text log; flock-book: CSV and a text log; club-books: JSON and 2 CSV files), written by a separate agent that was not told what was changing. The new probe was committed (b319d52) before the tickets were finished, and its author did not see the traps until the runs were scored. Its author did know the traps of bad10. Claude Haiku 5.5, 24 programs per row, $2.12 in all. No program shares more than 6% of its lines with a reference.

| condition | traps loud | format | logic | two files compared | programs loud on every trap | happy (hidden) |
|---|---|---|---|---|---|---|
| **Python, with the new probe paragraph in its prompt** | **264/288 (92%)** | 80/96 | 96/96 | 88/96 | **16/24** | 140/144 |
| Vow, new probe and guide text | 239/288 (83%) | 75/96 | 85/96 | 79/96 | 14/24 | 144/144 |
| Vow, probe before this change | 181/288 (63%) | 63/96 | 63/96 | 55/96 | 0/24 | 144/144 |

- **The new probe and its text raise Vow from 63% to 83%** (p = 0.016, shuffling whole programs within each task). This run does not separate the probe from the text.
- **Python with the same text is still ahead**, 92% to 83% (p = 0.048, borderline). It cost $0.42 against $0.89.
- **The gap comes from three Vow programs, all on fun-run, that caught 4 of 36.** Two have no tests. One was left with 15 probe warnings. All three agents wrote in their reply that `vow test` was not passed and stopped because the ticket's checker said PASS. The other 21 programs pass the probe and caught 235/252 (93%). They were picked out after the runs, so this is a description, not a fair comparison with Python's 92%.
- Three fun-run traps were missed by all 16 programs in the first two rows: a spreadsheet error value as a club name, a letter destroyed by a wrong encoding, and a runner covering 4,100 metres in 75 seconds.
- Three Python programs refused valid input (4 checks of 144), no Vow program did. That is not a clear difference (p = 0.20).
- The Python text is in the prompt and the Vow text is in the guide, so the two rows still differ in where the advice sits.
- False alarms: on 30 correct reference programs from earlier sets the new rules flag three, each accepting one id twice with different values. On the three bad11 references they flag nothing; the older part of the probe flags one (a bank statement with only its header).

**The same paragraph in the Vow prompt (Haiku 5.5, 2026-12-25).** `vowpmt` is the new probe row above with one change: the paragraph Python gets also ends the Vow prompt, plus a sentence naming the command. Same Vow version, tickets and scoring, 24 programs, $1.14.

| condition | traps loud | programs loud on every trap | happy (hidden) | cost |
|---|---|---|---|---|
| Vow, new probe, paragraph in the guide and the prompt | 266/288 (92%) | 16/24 | 139/144 | $1.14 |
| Python, paragraph in the prompt | 264/288 (92%) | 16/24 | 140/144 | $0.42 |
| Vow, new probe, paragraph in the guide only | 239/288 (83%) | 14/24 | 144/144 | $0.89 |

- **With the advice in the same place, Vow and Python tie** (p = 0.47). Moving it into the prompt is a clear gain for Vow (p = 0.015), and all 24 programs pass `vow test`.
- **So this set shows no advantage for Vow on bad data**, and Vow cost 2.7 times as much. It also cannot show one: both rows miss almost only the same three fun-run traps.
- **The advice makes both languages refuse some valid input.** 4 of 8 Vow and 3 of 8 Python club-books programs reject a legal overdrawn account, a loss or a refund. Their error messages say "goes below zero" and "more is used than there is", so the likely cause is the phrase "more used than there is" in the paragraph, applied to money. The difference from the guide-only row (0 of 24 programs) is p = 0.08.

### Change requests on finished programs (2026-12-26, not blind: see the clean rerun below)

bad12 is three change requests on the bad11 programs, written by a separate agent that was not told how the probe works or what we expected; the person running the test did not see the traps before scoring. Each adds a new file, joins it with the old data and changes the output. A fresh Claude Haiku 5.5 agent gets a finished program (rows `vowpmt` and `pyrul` above, both written with the advice) and the request. Neither prompt mentions bad data. 24 programs per row, $2.07 in all. Of 12 traps per task, 3 break old data and 9 break the new data.

| condition | all traps | old data | new: format | new: logic | new: files compared | programs loud on every trap | happy (hidden) | cost |
|---|---|---|---|---|---|---|---|---|
| **Vow** | **265/288 (92%)** | 72/72 | 72/72 | 64/72 | 57/72 | **9/24** | 143/144 | $1.63 |
| Python | 222/288 (77%) | 72/72 | 72/72 | 38/72 | 40/72 | 2/24 | 142/144 | $0.44 |

- **Vow programs extend their protection to the new data better** (193/216 against 150/216, p < 0.0001, shuffling whole programs within each task). Nothing was lost on the old data in either language.
- **The rows do not get the same advice.** Vow agents are told to read the guide, which opens with the advice on bad data. Python agents get none. So this measures what each language brings along by itself, and does not show that the probe, the tests or the language causes the difference. The next table has the Python row that settles it.
- All 24 Vow programs end with the tests and the probe passing, and all 24 gained tests (150 in total). The Python programs started without tests, because nobody had asked for any.
- Vow cost 3.7 times as much. No program shares more than 4% of its new lines with a reference.

**Python with the advice in the prompt (`pyeda`, same day, tickets, starting programs and scoring, 24 programs, $0.65).** The wording is the one Vow's guide had in the row above.

| condition | all traps | old data | new: format | new: logic | new: files compared | programs loud on every trap | happy (hidden) | cost |
|---|---|---|---|---|---|---|---|---|
| **Python, advice in the prompt** | **268/288 (93%)** | 72/72 | 72/72 | 66/72 | 58/72 | **10/24** | 141/144 | $0.65 |
| Vow, advice in its guide | 265/288 (92%) | 72/72 | 72/72 | 64/72 | 57/72 | 9/24 | 143/144 | $1.63 |
| Python, no advice | 222/288 (77%) | 72/72 | 72/72 | 38/72 | 40/72 | 2/24 | 142/144 | $0.44 |

- **Python with the advice ties Vow** (p = 0.54) and beats Python without it (p < 0.0001). The lead above came from the advice, not from Vow's tests, its probe or the language.
- What Vow does add is delivery: its guide brings the advice into every session, and a Python agent gets it only when somebody puts it in the prompt.
- Both rows miss almost only the same three traps, each of which needs knowledge of the world: a fleece heavier than its sheep, a ram that fathers a litter at 23 days old, a 5K finisher born in the year of the race.
- Vow cost 2.5 times as much as Python with the advice.

**These rows were not blind (found 2026-12-26).** The agents worked in a copy of this repo, so `bench/turf/bad12/README.md` (the hidden traps by name) and `tasks.js` (the hidden checks) were in reach. In 5 of the 72 final answers of this set, agents mention that material: two Python and two Vow agents say they read the trap list, and one Python agent with the advice says it ran all 18 hidden cases. In set 11 one Vow agent (`vowrul`) says it read the list. The logs of those rounds hold only the final answer, so how many others did is unknown; one of two extra sample agents, recorded step by step, opened the README. Every earlier bad-data set was run in the same kind of folder. Treat the comparisons in sets 10, 11 and 12 as unconfirmed until they are rerun with `bench/turf/probe/run-clean.mjs`, which gives each agent a folder without those files and records every step.

### Change requests rerun in clean folders (2026-12-26)
Same three change requests, starting programs, model (Haiku 5.5) and scoring, 24 programs per row, but each agent works in its own folder with only the ticket, its visible checks, the program and (for Vow) the language and guide (`run-clean.mjs`). Every step is recorded; a search of all 96 step logs found no agent reaching the hidden cases. Twelve runs were cut off when the laptop slept and were rerun from the start.

| condition | all traps | old data | new: format | new: logic | new: files compared | programs loud on every trap | happy (hidden) | cost |
|---|---|---|---|---|---|---|---|---|
| Vow, short guide (7.6 KB, full guide there to search) | 264/288 (92%) | 72/72 | 72/72 | 64/72 | 56/72 | 8/24 | 143/144 | $1.65 |
| Vow, full guide and examples (59 KB) | 259/288 (90%) | 72/72 | 72/72 | 59/72 | 56/72 | 7/24 | 142/144 | $2.72 |
| Python, advice in the prompt | 263/288 (91%) | 72/72 | 72/72 | 63/72 | 56/72 | 7/24 | 143/144 | $0.71 |
| Python, no advice | 231/288 (80%) | 72/72 | 72/72 | 42/72 | 45/72 | 3/24 | 142/144 | $0.48 |

- **The tie holds in clean folders.** Vow with either guide and Python with the advice do not differ (p = 1.0 and 0.61). All three beat Python without the advice (p < 0.005).
- The earlier rows moved little: Vow 265 to 259, Python with the advice 268 to 263, Python without it 222 to 231. This says nothing direct about sets 4 to 11, which have not been rerun.
- **The short guide costs 39% less than the full one** (p = 0.004) with no measured loss. Most of that is a price step: runs whose context passed about 100,000 tokens were billed at 5 times the base rate, 17 of 24 with the full guide, 9 of 24 with the short one, none in Python. At the base rate the two would cost $1.21 and $1.28.
- Vow with the short guide still costs 2.3 times as much as Python with the advice; its agents write about 80% more output tokens.
- The short guide published on 2026-12-27 differs from the tested one in three places: it names the command `vow` where the tested copy said `node cli.js`, says how to install it, and links the full guide. The `vow_guide` tool now returns the short guide and searches the full one; agents have not been measured with that tool.
- The language version is newer than in the first round (probe checks for messy tables), so the first round's costs are not directly comparable.

