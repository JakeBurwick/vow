# Library loans: loans returned and days late per member, books out, longest loan. Fails loudly on any line it cannot read.
import datetime, re, sys

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def day(s, n):
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", s):
        fail(f"line {n}: bad day {s!r}")
    try:
        return datetime.date.fromisoformat(s).toordinal()
    except ValueError:
        fail(f"line {n}: impossible day {s!r}")

lines = sys.stdin.read().split("\n")
if lines and lines[-1] == "":
    lines.pop()
out, members, done, prev = {}, set(), [], None
for n, line in enumerate(lines, 1):
    f = line.split(" ")
    if len(f) < 3:
        fail(f"line {n}: expected at least 3 fields, got {len(f)}")
    bid, ev = f[1], f[2]
    if ev not in ("borrowed", "renewed", "returned"):
        fail(f"line {n}: unknown event {ev!r}")
    want = 4 if ev == "borrowed" else 3
    if len(f) != want:
        fail(f"line {n}: expected {want} fields for {ev}, got {len(f)}")
    if bid == "":
        fail(f"line {n}: missing book id")
    d = day(f[0], n)
    if prev is not None and d < prev:
        fail(f"line {n}: day {f[0]} is earlier than the line before it")
    prev = d
    if ev == "borrowed":
        if f[3] == "":
            fail(f"line {n}: missing member")
        if bid in out:
            fail(f"line {n}: {bid} is borrowed while it is already out")
        out[bid] = {"m": f[3], "b": d, "due": d + 21}
        members.add(f[3])
        continue
    if bid not in out:
        fail(f"line {n}: {bid} is {ev} but it is not out on loan")
    loan = out[bid]
    if ev == "renewed":
        if d > loan["due"]:
            fail(f"line {n}: {bid} is renewed when it is already overdue")
        loan["due"] = d + 21
    else:
        done.append({"id": bid, "m": loan["m"], "days": d - loan["b"], "late": max(0, d - loan["due"])})
        del out[bid]
if not done:
    fail("no loan is returned, there is no longest loan")
for m in sorted(members):
    mine = [x for x in done if x["m"] == m]
    print(m, len(mine), sum(x["late"] for x in mine))
print("out", len(out))
top = min(done, key=lambda x: (-x["days"], x["id"]))
print("longest", top["id"], top["days"])
