# Vow

A programming language built for AI agents to write.

Coding agents work in a loop: write code, run it, read the error, fix it. Vow is designed around that loop. Every error says what is wrong, where, and the likely fix, in words an agent can act on without a human. Failure is a value you must handle, functions declare what they can touch, and the compiler checks as much as it can before anything runs. Vow is written from scratch in JavaScript with no dependencies and compiles to fast JavaScript.

**Try it in your browser:** [vow-lang.vercel.app](https://vow-lang.vercel.app) has a playground, a 12-lesson tutorial and the full reference.

## What makes it different

- **Errors are repair instructions.** Each one names the problem, points at the line, and suggests the fix.
- **No nulls, no exceptions.** Anything that can fail returns `ok(value)` or `err(message)`, and Vow refuses programs that ignore one.
- **Capabilities in the signature.** A function that touches the network, files or environment must say `uses net`, `uses fs` or `uses env`. `--sandbox` refuses a program that reaches further than you allow, before it runs.
- **Contracts with blame.** `expects` and `ensures` are checked; some broken calls are rejected before the program runs, and at runtime the error says whether the caller or the function is at fault.
- **No type annotations.** Every type is inferred, including generics.

```vow
fn parsePrice(text) {
  let n = num(text)?
  if n < 0 { return err("a price can't be negative") }
  return ok(n)
}

for raw in ["4.50", "abc", "-2"] {
  match parsePrice(raw) {
    ok(p) => print("${raw}: ${fixed(p, 2)}")
    err(e) => print("${raw}: ${e}")
  }
}
```

```
4.50: 4.50
abc: "abc" is not a number
-2: a price can't be negative
```

## Install

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
npm install -g github:JakeBurwick/vow
echo 'print("Hello, Vow!")' > hello.vow
vow hello.vow
```

This installs two commands: `vow`, the compiler and runner, and `vow-mcp`, an MCP server for AI coding tools.

| Command | What it does |
|---|---|
| `vow app.vow [args...]` | Run a program (compiled to JavaScript) |
| `vow --check app.vow` | Type-check without running |
| `vow test app.vow` | Run the file's `test "name" { ... }` blocks; exit 1 if any fails (`--filter word` narrows them). When all pass, the bad-input probe corrupts the inputs of the `run(args, stdin)` tests and exits 1 if a corrupted copy still printed a normal answer (`--no-probe` skips it) |
| `vow --sandbox --allow fs=./data app.vow` | Only let the program touch `./data`, checked before it runs |
| `vow --allow fs-read=./data app.vow` | Let it read `./data` and never write a file |
| `vow --sandbox --allow net=api.example.com app.vow` | Only let it call one host |
| `vow --seed 7 game.vow` | Make random numbers repeatable |
| `vow --interp app.vow` | Use the interpreter instead of the compiler |
| `vow --max-steps 500000000 app.vow` | Raise the step cap for heavy work (default 50,000,000; `0` = no limit) |

To hack on Vow itself, clone the repository and run the CLI from the clone with `node cli.js` in place of `vow`:

```sh
git clone https://github.com/JakeBurwick/vow.git
cd vow
echo 'print("Hello, Vow!")' > hello.vow
node cli.js hello.vow
```

Programs can span files with `import "./shapes.vow" as shapes`. See `programs/todo-cli/` for a multi-file example.

## Use Vow with your AI

Vow is meant to be written by AI coding tools. Give your tool the guide once and it can write, check and fix Vow on its own.

1. **Install:** `npm install -g github:JakeBurwick/vow`
2. **Tell your tool about Vow.** Paste this into Claude Code, Codex, Cursor or any coding agent:

   > This project uses Vow, a programming language for AI agents. Before writing any Vow, read https://vow-lang.vercel.app/llms.txt and the guide it links to. Run programs with `vow file.vow`. After every edit run `vow --check file.vow` and fix each error using its "Likely fix" line. Before finishing, add test blocks for each example and error case and run `vow test file.vow`. Vow has no null and no exceptions: handle every Result with match or ?.

3. **Add it to your project (optional).** Copy [`templates/AGENTS.md`](templates/AGENTS.md) into your project root as `AGENTS.md` so your agent picks it up automatically. It has the same instructions plus the five rules agents miss most.
4. **Connect the Vow tools (optional).** In Claude Code, `claude mcp add vow -- vow-mcp` gives the agent `vow_guide`, `vow_check`, `vow_run` and `vow_test` tools. Any other MCP client can launch the `vow-mcp` command over stdio.

Tested in October 2026 with Claude Haiku 4.5, Anthropic's smallest current model at the time. Larger models should do at least as well. Comparable small models from other labs should behave similarly, since everything Vow needs is in its guide, but they have not been measured. A very small local model (Llama 3.2 3B) could not solve these tasks in Vow or in TypeScript.

## Learn

- [Tutorial](https://vow-lang.vercel.app/#learn): 12 short lessons, each runnable in the browser.
- [`bench/VOW_GUIDE_SHORT.md`](bench/VOW_GUIDE_SHORT.md): agents read this first to find one whole program, syntax rules that differ from other languages, and common builtins, then check `bench/VOW_GUIDE.md` for everything else.
- [`bench/VOW_GUIDE.md`](bench/VOW_GUIDE.md): the complete language guide, written so an AI agent can learn Vow from it in one read. [`llms.txt`](llms.txt) points agents to it.
- [`programs/`](programs/): example programs, including a live stock ticker, a Lisp interpreter and a multi-file to-do app.

## Does it work?

Vow was measured with AI agents (Claude Haiku) on problems it was never tuned on. The full method and every number are in [`RESULTS.md`](RESULTS.md).

Measured October to December 2026 (dates per row). Numbers may be out of date; `RESULTS.md` has the latest.

Notice, updated December 27, 2026: The bad data results from before December 26, 2026 are unconfirmed. In those tests the AI agents worked in a copy of the Vow project. That copy also held the hidden bad data cases. Some agents reported reading the list of cases. The old logs do not show how many did. This could have changed the scores of Vow, Python and TypeScript. One set, the change requests, was run again on December 26, 2026. Each agent got a folder without the hidden cases, and every step was recorded. A search of all 96 records found no agent reaching the hidden cases. In that rerun Vow and Python tied when both got the same advice. The other sets have not been run again.

| Measure | Vow | Comparison | Measured |
|---|---|---|---|
| Solutions with a silent bug (passed visible tests, wrong on hidden ones), 6 JSON and CSV tasks | 0 of 12 | Python 3 of 12 (same round, 2026-10-19), TypeScript 23 of 30 | 2026-10-17 |
| Solutions with a silent bug, 3 fresh tasks written after those fixes (JSON config merge, timesheet hours, Unicode word counts) | 2 of 12 | Python 2 of 12, TypeScript 0 of 12 | 2026-10-19 |
| Bad data the task never mentioned, flagged instead of a normal-looking wrong answer (3 rounds of 3 new tasks; Vow fixes between rounds) | 8%, 52%, 56% | Python 81%, 74%, 71%; TypeScript 29%, 23%, 55% | 2026-10-20 |
| Same, 4th to 6th sets (9 new tasks, 6th set 42% logic traps), with the bad-input probe in `vow test` (Claude Haiku 5.5, 36 programs each) | 68% (75%, 70%, 57%) | Python 53% (61%, 51%, 45%); Vow with the probe off 51% (55%, 58%, 39%); TypeScript 20% (27%, 19%, 14%) | 2026-11-16 |
| Same 6th set on Claude Sonnet 5.5 (12 programs each; extra row: probe described in the guide but switched off) | 85% (logic traps 83%) | Python 39% (logic 19%); Vow probe off 35%; guide text only 35%; TypeScript 21% | 2026-11-16 |
| 7th set, dates across days (car rentals, van hires, library loans), Claude Sonnet 5.5, after the probe learned to swap dates (12 programs each) | 90% (end-before-start 19 of 20) | Vow probe before date swap 63% (7 of 20); Python 48% (0); Vow probe off 43% (0); TypeScript 15% (0) | 2026-12-11 |
| 8th set (referendum counts, theatre bookings, bus runs), Claude Sonnet 5.5, after fixing a probe bug that skipped tests holding their input in a variable (24 programs each) | 84% (last five rounds 92%) | Vow probe before the fix 74% (81%), old probe skipped 10 of 24 programs; Python 45%; TypeScript 28% | 2026-12-20 |
| 9th set (grain silos, river basins, lift log), Claude Sonnet 5.6, a newer model than the 8th set (24 programs each) | 100% (240 of 240) | Python 79%; TypeScript 76%; Vow with the older probe report 99.6%; Vow probe off 70% | 2026-12-23 |
| 10th set, programs that read files (travel claims, bakery batches, harbour dues), Claude Sonnet 5.6, after the probe learned to corrupt files (24 programs each) | 100% (288 of 288) | Python given the guide's paragraph about the probe 100% (288 of 288); Vow with that paragraph but no probe on files 92%; Vow with neither 41%; Python 39%; TypeScript 20%. In the earlier sets Python and TypeScript never got that paragraph | 2026-12-23 |
| Same 10th set on the smaller Claude Haiku 5.5 (24 programs each) | 66% (191 of 288); 5 of 24 programs had no tests, so the probe never ran on them | Python given the guide's paragraph about the probe 91% (263 of 288); Python 35% | 2026-12-23 |
| 11th set, three more tasks that join files (fun run, flock book, club books), Claude Haiku 5.5, after the probe learned to break the rules the test data follows (24 programs each) | 83% (239 of 288); 92% (266 of 288) with the paragraph about the probe in the prompt too | Python with the same paragraph in its prompt 92% (264 of 288), at 37% of Vow's cost; Vow with the probe before this change 63% (181 of 288) | 2026-12-25 |
| Change requests on finished programs, each agent in its own folder without the hidden cases, Claude Haiku 5.5 (24 programs each) | 92% (264 of 288) with the short guide, $1.65; 90% (259 of 288) with the full guide and examples, $2.72 | Python with the same advice in its prompt 91% (263 of 288), $0.71; Python without it 80% (231 of 288), $0.48 | 2026-12-26 |
| Recursive fib(32) | 0.09 s | Python 0.14 s | 2026-10-07 |
| Agent code passing 150 fresh hidden tests per task | 99.5% | TypeScript 99.3% | 2026-10-08 |
| Failed submissions, 3 new hard tasks (Lisp interpreter, JSON schema validator, spreadsheet), 9 runs | 1 | TypeScript 0 | 2026-10-13 |
| Same 3 hard tasks after that night's fixes, 9 runs | 0 | TypeScript 0 (unchanged, Oct 13) | 2026-10-14 |
| Failed submissions, 2 multi-file programs (3+ files, 190 to 390 lines), 6 runs | 0 | TypeScript 0 | 2026-10-14 |
| Failed submissions, 4 new moderately hard tasks, 12 runs | 0 | TypeScript 0 | 2026-10-13 |
| Failed submissions per run, older hard set, agents may run code first | 1.0 (2.3 a day earlier) | TypeScript 1.0 | 2026-10-13 (TS 2026-10-12) |
| Failed attempts, same tasks, no running allowed | 15 | TypeScript 7 | 2026-10-08 |
| Failed submissions, same 3 hard tasks on Claude Sonnet 5.5 and Opus 5.5, 18 runs per language | 1 | TypeScript 0 | 2026-11-05 |
| Attack programs blocked by the sandbox (6 of 7 on 2026-10-02, before the read-only file grant) | 7 of 7 | Deno 7 of 7 | 2026-11-12 |
| Real jobs finished in those 7 attack programs | 2 of 7 | Deno 7 of 7 | 2026-11-12 |

On October 13, after fixes for built-in tests, clearer documentation, and checker bugs, testing on three new hard tasks produced one failed submission for Vow and zero for TypeScript across nine runs, with every run solved. The single Vow failure occurred when the agent misread the specification. Tests from October 7 to 12 on an older task set recorded about twice as many attempts in Vow as in TypeScript, while tests with Claude Sonnet produced zero failed submissions in both languages. On November 5, 2026, Claude Sonnet 5.5 and Claude Opus 5.5 solved every task across 36 runs, with 1 failed submission for Vow and 0 for TypeScript. On November 12, 2026, the new read-only grant blocked the single sandbox attack Vow had missed in October.

## Development

```sh
npm test            # runs test.js and compile-test.js
python3 bench/hidden/run.py   # hidden-test correctness check
```

`compile-test.js` runs every test program, saved solution and example through both the compiler and the interpreter and requires identical output.

| Path | Contents |
|---|---|
| `lang/` | Lexer, parser, type checker, contract prover, interpreter, compiler |
| `cli.js`, `cli-main.js` | Command-line tool and sandbox |
| `index.html`, `app.js`, `learn.js` | Website, playground and tutorial |
| `bench/` | Agent benchmark: tasks, judge, logs, solutions, hidden tests |
| `mcp/` | MCP server (the `vow-mcp` command) so AI agents can check and run Vow code |
| `templates/AGENTS.md`, `llms.txt` | Instructions for AI coding tools that write Vow |

## Contact

Vow by Jake Burwick, not affiliated with vow-lang.com.

vowlang@proton.me. For security problems, see [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).
