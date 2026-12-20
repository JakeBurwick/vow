# Referendum count: yes, no and turnout per district, overall result, highest turnout. Fails loudly on any row it cannot read.
import re, sys
from fractions import Fraction

HEADER = "station,district,registered,yes,no,blank,ballots"

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def pct(b, r):
    t = (2000 * b + r) // (2 * r)
    return f"{t // 10}.{t % 10}"

lines = sys.stdin.read().split("\n")
if lines and lines[-1] == "":
    lines.pop()
if not lines:
    fail("empty input, no header")
if lines[0] != HEADER:
    fail(f"bad header {lines[0]!r}")
names = HEADER.split(",")
seen, dist, rows = {}, {}, []
for n, line in enumerate(lines[1:], 2):
    f = line.split(",")
    if len(f) != 7:
        fail(f"line {n}: expected 7 fields, got {len(f)}")
    st, d = f[0], f[1]
    if d == "":
        fail(f"line {n}: missing district")
    if not re.fullmatch(re.escape(d) + r"-[0-9]+", st):
        fail(f"line {n}: station {st!r} does not belong to district {d!r}")
    if st in seen:
        fail(f"line {n}: station {st} is already on line {seen[st]}")
    seen[st] = n
    for k in range(2, 7):
        if not re.fullmatch(r"[0-9]+", f[k]):
            fail(f"line {n}: bad {names[k]} count {f[k]!r}")
    reg, yes, no, blank, bal = map(int, f[2:])
    if reg == 0:
        fail(f"line {n}: {st} has no registered voters")
    if yes + no + blank != bal:
        fail(f"line {n}: yes, no and blank add up to {yes + no + blank}, not {bal} ballots")
    if bal > reg:
        fail(f"line {n}: {bal} ballots but only {reg} registered voters")
    rows.append((st, reg, yes, no, blank, bal))
    t = dist.setdefault(d, [0, 0, 0, 0])
    for i, v in enumerate((yes, no, bal, reg)):
        t[i] += v
if not rows:
    fail("no stations, there is no highest turnout")
for d in sorted(dist):
    yes, no, bal, reg = dist[d]
    print(d, yes, no, pct(bal, reg))
print("result", sum(r[2] for r in rows), sum(r[3] for r in rows), sum(r[4] for r in rows))
top = min(rows, key=lambda r: (-Fraction(r[5], r[1]), r[0]))
print("highest", top[0], pct(top[5], top[1]))
