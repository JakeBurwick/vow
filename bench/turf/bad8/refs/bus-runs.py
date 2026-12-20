# Bus runs: minutes, passengers and peak load per run, busiest stop, fullest run. Fails loudly on any line it cannot read.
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
runs, stops, prev = {}, {}, 0
WANT = {"start": 4, "stop": 6, "end": 3}
for n, line in enumerate(lines, 1):
    f = line.split(" ")
    if len(f) < 3:
        fail(f"line {n}: expected at least 3 fields, got {len(f)}")
    if not re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]", f[0]):
        fail(f"line {n}: bad time {f[0]!r}")
    t = int(f[0][:2]) * 60 + int(f[0][3:])
    if t < prev:
        fail(f"line {n}: {f[0]} is earlier than the line before it")
    prev = t
    run, ev = f[1], f[2]
    if run == "":
        fail(f"line {n}: missing run id")
    if ev not in WANT:
        fail(f"line {n}: unknown event {ev!r}")
    if len(f) != WANT[ev]:
        fail(f"line {n}: expected {WANT[ev]} fields for {ev}, got {len(f)}")
    if ev == "start":
        if run in runs:
            fail(f"line {n}: run {run} has already started")
        cap = num(f[3], n, "capacity")
        if cap == 0:
            fail(f"line {n}: bad capacity 0")
        runs[run] = {"from": t, "to": None, "cap": cap, "on": 0, "now": 0, "peak": 0, "seen": set()}
        continue
    r = runs.get(run)
    if r is None or r["to"] is not None:
        fail(f"line {n}: {ev} for run {run}, which is not under way")
    if ev == "end":
        if r["now"] != 0:
            fail(f"line {n}: run {run} ends with {r['now']} passengers still aboard")
        r["to"] = t
        continue
    stop = f[3]
    if stop == "":
        fail(f"line {n}: missing stop name")
    on, off = num(f[4], n, "boarding count"), num(f[5], n, "alighting count")
    if stop in r["seen"]:
        fail(f"line {n}: run {run} has already called at {stop}")
    r["seen"].add(stop)
    if off > r["now"]:
        fail(f"line {n}: {off} get off run {run}, which has only {r['now']} aboard")
    r["now"] += on - off
    if r["now"] > r["cap"]:
        fail(f"line {n}: {r['now']} aboard run {run}, which has room for {r['cap']}")
    r["on"] += on
    r["peak"] = max(r["peak"], r["now"])
    stops[stop] = stops.get(stop, 0) + on + off
if not runs:
    fail("no runs, there is no fullest run")
for k, r in runs.items():
    if r["to"] is None:
        fail(f"run {k} never ends")
if not stops:
    fail("no stops, there is no busiest stop")
for k in sorted(runs):
    r = runs[k]
    print(k, r["to"] - r["from"], r["on"], r["peak"])
s = min(stops, key=lambda k: (-stops[k], k))
print("busiest", s, stops[s])
full = {k: r["peak"] * 100 // r["cap"] for k, r in runs.items()}
k = min(full, key=lambda k: (-full[k], k))
print("fullest", k, full[k])
