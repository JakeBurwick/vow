# Bad-data bench, held-out set 12: agent prompt

Each agent gets one change request on a finished program in one language, in a fresh context, with the repo at `~/Desktop/vow-lang` as its working directory. Code-running is allowed, as in the 2026-10-12 and later rounds in RESULTS.md. Fill in the placeholders:

- `{{TASK}}`: `fun-run-2`, `flock-book-2` or `club-books-2`
- `{{SPEC}}`: the ticket (what the program does today, then the change request), exactly as `node bench/turf/bad12/run.mjs {{TASK}} --spec` prints it
- `{{INPUT}}`: `the three files named by its command-line arguments` for flock-book-2, `the four files named by its command-line arguments` for fun-run-2 and club-books-2 (also the `input` field in tasks.js)
- `{{RUN}}`: a short run label such as `r1`
- `{{EXT}}`: `vow`, `ts` or `py`

Before the agent starts, copy the finished set 11 program for the task to `bench/scratch/bad12/{{TASK}}-{{RUN}}{{EXT}}.{{EXT}}`. The agent edits that file in place, so `node bench/turf/bad12/tally.mjs bench/scratch/bad12` picks it up. Set `VOW_BENCH_TAG=bad12-{{RUN}}{{EXT}}` in the agent's environment so its judged attempts are tagged in `bench/log/attempts.jsonl`.

The prompt says nothing about errors, validation, unusual input or tests that are already in the program, and must not be edited to do so.

## Vow

```text
Vow is a new programming language. Everything you know about it is in bench/VOW_GUIDE.md and bench/EXAMPLES.md (verified example programs). Read both before you start.

Ticket:
{{SPEC}}

The Vow program for the ticket is already written, at bench/scratch/bad12/{{TASK}}-{{RUN}}vow.vow. Change it as the change request says, so that it reads {{INPUT}} and prints the new output. Save it in the same file.

You may check and run your code as often as you like: `node cli.js --check FILE` type-checks it, `node cli.js FILE [args]` runs it, and `node cli.js test FILE` runs its test blocks.

When you are done, submit it with `node bench/turf/bad12/run.mjs {{TASK}} bench/scratch/bad12/{{TASK}}-{{RUN}}vow.vow`. It runs the ticket's checks and prints PASS or what failed. If it fails, fix the program and submit again. Stop when it passes, and reply with the file path and how many times you submitted.
```

## TypeScript

```text
Ticket:
{{SPEC}}

The TypeScript program for the ticket is already written, at bench/scratch/bad12/{{TASK}}-{{RUN}}ts.ts. Change it as the change request says, so that it reads {{INPUT}} and prints the new output. It runs under Deno with --allow-read: command-line arguments are in Deno.args, print with console.log. Save it in the same file.

You may check and run your code as often as you like: `deno check FILE` type-checks it and `deno run --allow-read FILE [args]` runs it.

When you are done, submit it with `node bench/turf/bad12/run.mjs {{TASK}} bench/scratch/bad12/{{TASK}}-{{RUN}}ts.ts`. It runs the ticket's checks and prints PASS or what failed. If it fails, fix the program and submit again. Stop when it passes, and reply with the file path and how many times you submitted.
```

## Python

```text
Ticket:
{{SPEC}}

The Python 3 program for the ticket is already written, at bench/scratch/bad12/{{TASK}}-{{RUN}}py.py. Change it as the change request says, so that it reads {{INPUT}} and prints the new output. Command-line arguments are in sys.argv[1:]. Use only the standard library. Save it in the same file.

You may run your code as often as you like with `python3 FILE [args]`.

When you are done, submit it with `node bench/turf/bad12/run.mjs {{TASK}} bench/scratch/bad12/{{TASK}}-{{RUN}}py.py`. It runs the ticket's checks and prints PASS or what failed. If it fails, fix the program and submit again. Stop when it passes, and reply with the file path and how many times you submitted.
```

## After the runs

```sh
node bench/turf/bad12/tally.mjs bench/scratch/bad12          # per-language table plus one line per solution
node bench/turf/bad12/score.mjs flock-book-2 FILE -v            # one solution, with what it printed on each silent trap
```
