# Vow: short guide for agents

Vow is a small statically typed language with inferred types. There are no nulls and no exceptions: anything that can fail returns a `Result`. This page is enough for most programs. `bench/VOW_GUIDE.md` (https://vow-lang.vercel.app/bench/VOW_GUIDE.md) is the full reference (web servers, HTTP, modules, contracts, regular expressions, Unicode): search it with `grep` when you need one of those, and do not read it from start to end.

## When a program is finished
**A program is finished when `vow test main.vow` exits 0.** A checker that comes with the ticket does not settle it: those checks rarely include bad input. Put `test` blocks in the file, one per example in the ticket, using `run(args, stdin, files)`. If the program already has tests, update them for the new behaviour and add one for each new kind of input.

When the tests pass, `test` also corrupts their inputs one thing at a time and lists every copy that still printed a normal answer: fix the program for each one. If a listed input is really valid, add a test that runs exactly that input and expects its answer. A pass is not proof, because the probe cannot know the rules of the ticket's subject: go through each file and each pair of files for values that are well written and still impossible (two entries that cannot both be true, more items taken than were in stock, a step out of order, a limit passed), and stop with an error for each one. Stop only for what cannot be true: an overdrawn account, a loss, a refund, a tie or an unusually large value can be real, so print it.

## A whole program
```
// Units sold per region. Usage: vow sales.vow sales.csv regions.json
struct Sale { day, region, units }

fn load(path) uses fs {
  let rows = parseCsv(readFile(path)?)?
  if len(rows) < 2 { return err("${path}: no sales") }
  if join(rows[0], ",") != "day,region,units" { return err("${path}: unexpected header") }
  let sales = []
  for row in slice(rows, 1, len(rows)) {
    if len(row) != 3 { return err("${path}: a row needs 3 fields: ${join(row, ",")}") }
    parseDate(row[0])?
    let units = int(row[2])?
    if units < 0 { return err("${path}: negative units on ${row[0]}") }
    push(sales, Sale { day: row[0], region: row[1], units: units })
  }
  return ok(sales)
}

fn names(path) uses fs {
  let doc = parseJson(readFile(path)?)?
  let out = {}
  for r in jsonList(field(doc, "regions")) {
    let id = jsonStr(field(r, "id"))?
    if has(out, id) { return err("region ${id} is listed twice") }
    out[id] = jsonStr(field(r, "name"))?
  }
  return ok(out)
}

let sales = load(args()[0])?
let regions = names(args()[1])?
let totals = {}
for s in sales {
  if not has(regions, s.region) {
    eprint("error: unknown region ${s.region}")
    exit(1)
  }
  totals[s.region] = if has(totals, s.region) { totals[s.region] + s.units } else { s.units }
}
for id in sortBy(sort(keys(totals)), k => -totals[k]) { print("${regions[id]}: ${totals[id]}") }

test "ticket example" {
  let files = {
    "s.csv": "day,region,units\n2026-03-01,n,4\n2026-03-02,s,9\n2026-03-02,n,2\n",
    "r.json": `{"regions": [{"id": "n", "name": "North"}, {"id": "s", "name": "South"}]}`
  }
  expectEq(run(["s.csv", "r.json"], "", files), "South: 9\nNorth: 6\n")
}
test "unknown region stops" {
  let files = {"s.csv": "day,region,units\n2026-03-01,x,4\n", "r.json": `{"regions": [{"id": "n", "name": "North"}]}`}
  expectEq(run(["s.csv", "r.json"], "", files), "error: unknown region x\n")
}
test "one sale is enough" {
  let files = {
    "s.csv": "day,region,units\n2026-03-01,n,4\n",
    "r.json": `{"regions": [{"id": "n", "name": "North"}, {"id": "s", "name": "South"}]}`
  }
  expectEq(run(["s.csv", "r.json"], "", files), "North: 4\n")
}
```

## Rules that differ from other languages
- One statement per line, no semicolons. `and`, `or`, `not`; write `not (a == b)` or `a != b`.
- Only `"${expr}"` inserts a value; plain `{` and `}` are text. Escapes: `\n \t \" \\ \$`. Backtick strings are raw: no escapes, no interpolation, may span lines.
- No type annotations. A variable, a list and a map each keep one type; map keys are strings. Use a struct for records, and give every field each time.
- `let x = 1` declares, `x = 2` assigns. There is no `++`, `+=` or method call: `x = x + 1`, `len(xs)`, `upper(s)`.
- `if/else` and `match` are values: the last line of a block is its value. There is no ternary.
- Top-level code runs from top to bottom. A `fn` can be called before it is declared, but it only sees top-level variables declared above it.
- A fn that reads files says so, and so do its callers: `fn load(p) uses fs { ... }`. Reading stdin or `args()` needs nothing.
- `xs[i]` and `m[k]` stop the program when the item is missing. `get(xs, i)` and `get(m, k)` return a Result; `has(m, k)` is a bool.
- Every number is a 64-bit float. `7 / 2` is `3.5`, so use `floor(7 / 2)`. Whole numbers print without a decimal point.

## Results
- `let n = num(s)?` unwraps. Inside a fn an err goes back to the caller, and the fn returns `ok(...)` or `err("...")` on every path. At the top level an err prints `error: ...` to stderr and exits 1.
- `match num(s) { ok(n) => ... err(e) => ... }` needs both arms, each on its own line. An arm can be a block, and in a loop it can be `err(e) => continue`.
- An unused Result is a compile error. `?` is not allowed in tests.
- `match` also compares plain values: `match kind { "buy" => 1` newline `"sell" => -1` newline `_ => 0 }`.

## Builtins you will use most
- **Input:** `args()`, `readAll()`, `readFile(path)` (both give a Result), `lines(t)`. **Output:** `print(...)`, `eprint(...)` to stderr, `exit(code)`.
- **Text to number:** `num(s)` decimal, `int(s)` whole; both Results. `parseDate(s)` gives a Result with UTC milliseconds and refuses impossible dates, `isoDate(ms)` gives text (`slice(isoDate(ms), 0, 10)` is the date), `daysBetween(a, b)`; one day is `86400000`. `dateParts(ms)` has `year month day hour minute second weekday`.
- **Numbers:** `round(x, 2)`, `fixed(x, 2)` (text, always 2 decimals), `floor ceil trunc abs sqrt pow`, `min(a, b)`, `max(a, b)`, `isInt(x)`.
- **Text:** `split(s, sep)`, `join(xs, sep)`, `trim upper lower`, `slice(s, from, to)`, `contains(s, part)`, `startsWith endsWith`, `replace(s, old, new)`, `padLeft(s, n, "0")`, `padRight(s, n, " ")`, `repeat(s, n)`, `words(s)`, `str(x)`. Patterns are backtick strings: ``matches(s, `^\d+$`)``, ``find(s, `(\w+)=(\d+)`)`` gives a Result with `[whole, group1, group2]`.
- **Lists:** `len push pop range(0, n) sum reverse uniq slice(xs, from, to)`, `sort(xs)`, `sortBy(xs, x => x.key)`, `map filter any all count` as `map(xs, x => ...)`, `fold(xs, 0, (acc, x) => acc + x)`, `contains(xs, x)`, `indexOf(xs, x)` (Result). All except `push` and `pop` return new values. `sortBy` is stable: for two keys sort by the less important one first, or use `sortWith(xs, (a, b) => number)`.
- **Maps:** `{}` or `{"a": 1}`, `m[k] = v`, `keys(m)`, `values(m)`, `has(m, k)`, `remove(m, k)`.
- **CSV:** `parseCsv(text)` gives a Result with a list of rows, header included. Fields are not trimmed and rows can differ in length, so check `len(row)`.
- **JSON:** `parseJson(text)` (Result). `field(j, "k")` gives a json null when the key is missing; `isNull(j)`, `has(j, "k")`, `jsonType(j)`, `jsonList(j)` (`[]` when it is not an array, so check `jsonType(j) == "array"`), `jsonKeys(j)`, and `jsonNum jsonStr jsonBool` (Results). Write with `toJson(x)` or `prettyJson(x)`.

## Commands
`vow --check FILE` type-checks, `vow FILE [args]` runs, `vow test FILE` tests (installed with `npm install -g github:JakeBurwick/vow`; in a clone of the repo, `node cli.js` is the same command). Error messages name the line and a likely fix: apply it and run again.
