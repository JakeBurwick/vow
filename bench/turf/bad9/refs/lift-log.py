# Lift log: trips, floors, moving seconds and spare kilograms per lift, busiest floor, longest trip. Fails loudly on any line it cannot read.
import re, sys

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def num(s, n, what):
    if not re.fullmatch(r"[0-9]+", s):
        fail(f"line {n}: bad {what} {s!r}")
    return int(s)

lines = sys.stdin.read().split("\n")
if lines and lines[-1] == "":
    lines.pop()
lifts, arrivals, longest, prev = {}, {}, None, 0
WANT = {"ready": 5, "go": 6, "arrive": 4}
for n, line in enumerate(lines, 1):
    f = line.split(" ")
    if len(f) < 3:
        fail(f"line {n}: expected at least 3 fields, got {len(f)}")
    if not re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]", f[0]):
        fail(f"line {n}: bad time {f[0]!r}")
    h, m, s = map(int, f[0].split(":"))
    t = h * 3600 + m * 60 + s
    if t < prev:
        fail(f"line {n}: {f[0]} is earlier than the line before it")
    prev = t
    lift, ev = f[1], f[2]
    if lift == "":
        fail(f"line {n}: missing lift id")
    if ev not in WANT:
        fail(f"line {n}: unknown event {ev!r}")
    if len(f) != WANT[ev]:
        fail(f"line {n}: expected {WANT[ev]} fields for {ev}, got {len(f)}")
    if ev == "ready":
        if lift in lifts:
            fail(f"line {n}: lift {lift} is already ready")
        lifts[lift] = {"at": num(f[3], n, "floor"), "limit": num(f[4], n, "limit"), "to": None, "left": 0, "trips": 0, "floors": 0, "secs": 0, "load": 0}
        continue
    if lift not in lifts:
        fail(f"line {n}: {ev} for lift {lift}, which was never ready")
    l = lifts[lift]
    if ev == "go":
        a, b, load = num(f[3], n, "floor"), num(f[4], n, "floor"), num(f[5], n, "load")
        if l["to"] is not None:
            fail(f"line {n}: lift {lift} leaves again before it has arrived at floor {l['to']}")
        if a != l["at"]:
            fail(f"line {n}: lift {lift} leaves floor {a} but stands at floor {l['at']}")
        if a == b:
            fail(f"line {n}: lift {lift} leaves floor {a} for the same floor")
        if load > l["limit"]:
            fail(f"line {n}: {load} kg in lift {lift}, which takes at most {l['limit']}")
        l["to"], l["left"], l["load"] = b, t, max(l["load"], load)
        continue
    floor = num(f[3], n, "floor")
    if l["to"] is None:
        fail(f"line {n}: lift {lift} arrives but had not left")
    if floor != l["to"]:
        fail(f"line {n}: lift {lift} arrives at floor {floor} but had left for floor {l['to']}")
    secs = t - l["left"]
    l["trips"] += 1
    l["floors"] += abs(floor - l["at"])
    l["secs"] += secs
    l["at"], l["to"] = floor, None
    arrivals[floor] = arrivals.get(floor, 0) + 1
    if longest is None or (-secs, lift) < longest:
        longest = (-secs, lift)
for k, l in lifts.items():
    if l["to"] is not None:
        fail(f"lift {k} never arrives at floor {l['to']}")
if longest is None:
    fail("no trips, there is no busiest floor")
for k in sorted(lifts):
    l = lifts[k]
    print(k, l["trips"], l["floors"], l["secs"], l["limit"] - l["load"])
fl = min(arrivals, key=lambda k: (-arrivals[k], k))
print("busiest", fl, arrivals[fl])
print("longest", longest[1], -longest[0])
