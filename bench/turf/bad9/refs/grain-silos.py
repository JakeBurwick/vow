# Grain silos: tonnes in, out and held per farm, total held, highest level. Fails loudly on any row it cannot read.
import re, sys

HEADER = "silo,farm,entry,kind,tonnes,level"

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def hundredths(s, n, what):
    if not re.fullmatch(r"[0-9]+\.[0-9]{2}", s):
        fail(f"line {n}: bad {what} {s!r}")
    return int(s.replace(".", ""))

def show(c):
    return f"{c // 100}.{c % 100:02d}"

lines = sys.stdin.read().split("\n")
if lines and lines[-1] == "":
    lines.pop()
if not lines:
    fail("empty input, no header")
if lines[0] != HEADER:
    fail(f"bad header {lines[0]!r}")
silos, farms, best = {}, {}, None
for n, line in enumerate(lines[1:], 2):
    f = line.split(",")
    if len(f) != 6:
        fail(f"line {n}: expected 6 fields, got {len(f)}")
    silo, br, entry, kind = f[:4]
    if silo == "":
        fail(f"line {n}: missing silo")
    if br == "":
        fail(f"line {n}: missing farm")
    if not re.fullmatch(r"[0-9]+", entry):
        fail(f"line {n}: bad entry number {entry!r}")
    if kind not in ("in", "out"):
        fail(f"line {n}: unknown kind {kind!r}")
    tonnes = hundredths(f[4], n, "tonnes")
    level = hundredths(f[5], n, "level")
    if tonnes == 0:
        fail(f"line {n}: bad tonnes 0.00")
    a = silos.setdefault(silo, {"farm": br, "entry": 0, "level": 0})
    if a["farm"] != br:
        fail(f"line {n}: silo {silo} is at farm {a['farm']}, not {br}")
    if int(entry) != a["entry"] + 1:
        fail(f"line {n}: expected entry {a['entry'] + 1} of silo {silo}, got {entry}")
    now = a["level"] + (tonnes if kind == "in" else -tonnes)
    if now != level:
        fail(f"line {n}: level {f[5]} does not follow from {show(a['level'])} and {kind} of {f[4]}")
    a["entry"] += 1
    a["level"] = now
    b = farms.setdefault(br, [0, 0])
    b[0 if kind == "in" else 1] += tonnes
    if best is None or (-now, silo) < best:
        best = (-now, silo)
if best is None:
    fail("no entries, there is no highest level")
for br in sorted(farms):
    i, o = farms[br]
    print(br, show(i), show(o), show(i - o))
print("total", show(sum(i - o for i, o in farms.values())))
print("highest", best[1], show(-best[0]))
