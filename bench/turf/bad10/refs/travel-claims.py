# Travel claims: spent and allowance per trip and team, euros per kind, trips over their allowance, largest claim.
# Stops with an error on any line it cannot trust. Money is kept in whole cents, rates in ten-thousandths.
import re, sys
from datetime import date

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def table(path, header):
    try:
        with open(path, encoding="utf-8", newline="") as f:
            lines = f.read().split("\n")
    except (OSError, UnicodeDecodeError) as e:
        fail(f"cannot read {path}: {e}")
    if lines[-1] == "":
        lines.pop()
    if not lines or lines[0] != header:
        fail(f"{path}: expected the header {header}")
    rows = []
    for n, line in enumerate(lines[1:], 2):
        f = line.split(",")
        if len(f) != header.count(",") + 1:
            fail(f"{path} line {n}: expected {header.count(',') + 1} fields, got {len(f)}")
        if "" in f:
            fail(f"{path} line {n}: empty field")
        rows.append((f"{path} line {n}", f))
    return rows

def decimal(s, places, where):
    if not re.fullmatch(r"[0-9]+\.[0-9]{%d}" % places, s):
        fail(f"{where}: bad number {s!r}")
    return int(s.replace(".", ""))

def day(s, where):
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", s):
        fail(f"{where}: bad date {s!r}")
    try:
        return date.fromisoformat(s)
    except ValueError:
        fail(f"{where}: bad date {s!r}")

def euros(c):
    return f"{'-' if c < 0 else ''}{abs(c) // 100}.{abs(c) % 100:02d}"

if len(sys.argv) != 4:
    fail("expected three files: trips, rates, claims")

trips = {}
for where, (tid, person, team, start, end, daily) in table(sys.argv[1], "trip,person,team,start,end,daily"):
    if tid in trips:
        fail(f"{where}: trip {tid} is listed twice")
    a, b = day(start, where), day(end, where)
    if b < a:
        fail(f"{where}: trip {tid} ends before it starts")
    for o, t in trips.items():
        if t["person"] == person and a <= t["end"] and t["start"] <= b:
            fail(f"{where}: {person} is on trips {o} and {tid} at the same time")
    days = (b - a).days + 1
    trips[tid] = {"person": person, "team": team, "start": a, "end": b, "days": days,
                  "allowance": days * decimal(daily, 2, where), "claims": 0, "spent": 0}

rates = {}
for where, (cur, month, rate) in table(sys.argv[2], "currency,month,rate"):
    if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", month):
        fail(f"{where}: bad month {month!r}")
    if (cur, month) in rates or cur == "EUR":
        fail(f"{where}: unexpected second rate for {cur} in {month}")
    rates[cur, month] = decimal(rate, 4, where)
    if rates[cur, month] == 0:
        fail(f"{where}: the rate is zero")

claims, kinds = {}, {}
for where, (cid, tid, on, kind, cur, amount) in table(sys.argv[3], "claim,trip,date,kind,currency,amount"):
    if cid in claims:
        fail(f"{where}: claim {cid} is listed twice")
    if tid not in trips:
        fail(f"{where}: claim {cid} names trip {tid}, which is not in the trips file")
    t, d = trips[tid], day(on, where)
    if not t["start"] <= d <= t["end"]:
        fail(f"{where}: claim {cid} is dated {on}, outside trip {tid}")
    if kind not in ("travel", "hotel", "meals", "other"):
        fail(f"{where}: unknown kind {kind!r}")
    cents = decimal(amount, 2, where)
    if cents == 0:
        fail(f"{where}: the amount is zero")
    if cur != "EUR":
        if (cur, on[:7]) not in rates:
            fail(f"{where}: no rate for {cur} in {on[:7]}")
        cents = (cents * rates[cur, on[:7]] + 5000) // 10000
    claims[cid] = (cents, t["person"])
    kinds[kind] = kinds.get(kind, 0) + cents
    t["claims"] += 1
    t["spent"] += cents
if not claims:
    fail("no claims")

teams = {}
for tid, t in trips.items():
    print(f"trip {tid} {t['days']} days {t['claims']} claims spent {euros(t['spent'])} left {euros(t['allowance'] - t['spent'])}")
    g = teams.setdefault(t["team"], [0, 0, 0])
    g[0] += 1
    g[1] += t["spent"]
    g[2] += t["allowance"]
for name in sorted(teams):
    n, spent, allowance = teams[name]
    print(f"team {name} {n} trips spent {euros(spent)} left {euros(allowance - spent)}")
total = sum(kinds.values())
for kind in sorted(kinds, key=lambda k: (-kinds[k], k)):
    tenths = (2000 * kinds[kind] + total) // (2 * total)
    print(f"kind {kind} {euros(kinds[kind])} {tenths // 10}.{tenths % 10}%")
print("over", *([k for k, t in trips.items() if t["spent"] > t["allowance"]] or ["none"]))
big = min(claims, key=lambda c: (-claims[c][0], c))
print(f"largest {big} {claims[big][1]} {euros(claims[big][0])}")
print(f"total {euros(total)} of {euros(sum(t['allowance'] for t in trips.values()))}")
