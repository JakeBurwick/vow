# Car rentals: rentals, days and kilometres per car, totals, longest rental. Fails loudly on any row it cannot read.
import datetime, re, sys

HEADER = "car,customer,picked_up,returned,km_out,km_in"

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def day(s, n, what):
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", s):
        fail(f"line {n}: bad {what} day {s!r}")
    try:
        return datetime.date.fromisoformat(s).toordinal()
    except ValueError:
        fail(f"line {n}: impossible {what} day {s!r}")

def km(s, n, what):
    if not re.fullmatch(r"[0-9]+", s):
        fail(f"line {n}: bad {what} reading {s!r}")
    return int(s)

lines = sys.stdin.read().split("\n")
if lines and lines[-1] == "":
    lines.pop()
if not lines:
    fail("empty input, no header")
if lines[0] != HEADER:
    fail(f"bad header {lines[0]!r}")
rentals = []
for n, line in enumerate(lines[1:], 2):
    f = line.split(",")
    if len(f) != 6:
        fail(f"line {n}: expected 6 fields, got {len(f)}")
    if f[0] == "":
        fail(f"line {n}: missing car")
    if f[1] == "":
        fail(f"line {n}: missing customer")
    p, r = day(f[2], n, "pickup"), day(f[3], n, "return")
    ko, ki = km(f[4], n, "km_out"), km(f[5], n, "km_in")
    if r <= p:
        fail(f"line {n}: returned on {f[3]}, not after it was picked up on {f[2]}")
    if ki < ko:
        fail(f"line {n}: odometer reads {ki} when returned, lower than {ko} when picked up")
    rentals.append({"car": f[0], "cust": f[1], "p": p, "r": r, "ko": ko, "ki": ki, "n": n})
if not rentals:
    fail("no rentals, there is no longest rental")
cars = {}
for x in rentals:
    cars.setdefault(x["car"], []).append(x)
for c, rs in cars.items():
    rs.sort(key=lambda x: x["p"])
    for a, b in zip(rs, rs[1:]):
        if b["p"] < a["r"]:
            fail(f"line {b['n']}: {c} is picked up before its rental on line {a['n']} returns it")
        if b["ko"] < a["ki"]:
            fail(f"line {b['n']}: {c}'s odometer reads {b['ko']}, lower than {a['ki']} at the end of its rental on line {a['n']}")
for c in sorted(cars):
    rs = cars[c]
    print(c, len(rs), sum(x["r"] - x["p"] for x in rs), sum(x["ki"] - x["ko"] for x in rs))
print("total", sum(x["r"] - x["p"] for x in rentals), sum(x["ki"] - x["ko"] for x in rentals))
top = min(rentals, key=lambda x: (-(x["r"] - x["p"]), x["cust"]))
print("longest", top["cust"], top["r"] - top["p"])
