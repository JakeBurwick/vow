# Harbour dues: use of each berth, dues and cargo per ship and owner, longest stay, most ships moored at once.
# Stops with an error on anything it cannot trust.
import json, re, sys
from datetime import datetime

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def load(path):
    try:
        with open(path, encoding="utf-8", newline="") as f:
            return f.read()
    except (OSError, UnicodeDecodeError) as e:
        fail(f"cannot read {path}: {e}")

def records(doc, key, idkey, texts, numbers):
    rows = doc.get(key) if isinstance(doc, dict) else None
    if not isinstance(rows, list):
        fail(f"missing list {key!r}")
    found = {}
    for i, r in enumerate(rows, 1):
        if not isinstance(r, dict):
            fail(f"{key} {i}: expected an object")
        for k in texts:
            if not isinstance(r.get(k), str) or r[k] == "":
                fail(f"{key} {i}: bad or missing {k!r}")
        for k, low in numbers.items():
            if type(r.get(k)) is not int or r[k] < low:
                fail(f"{key} {i}: bad or missing {k!r}")
        if r[idkey] in found:
            fail(f"{key} {i}: {r[idkey]} is listed twice")
        found[r[idkey]] = r
    return found

if len(sys.argv) != 3:
    fail("expected two files: harbour, log")
try:
    doc = json.loads(load(sys.argv[1]))
except ValueError as e:
    fail(f"{sys.argv[1]}: invalid JSON: {e}")
berths = records(doc, "berths", "berth", ["berth"], {"metres": 1, "hourly": 1})
ships = records(doc, "ships", "ship", ["ship", "owner"], {"metres": 1, "hold": 1, "aboard": 0})
for name, s in ships.items():
    if s["aboard"] > s["hold"]:
        fail(f"{name} has more aboard than its hold takes")
aboard = {name: s["aboard"] for name, s in ships.items()}

lines = load(sys.argv[2]).split("\n")
if lines[-1] == "":
    lines.pop()
moored, stays, first, prev, peak = {}, [], None, None, 0
for n, line in enumerate(lines, 1):
    m = re.fullmatch(r"([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}) ([^ ]+) (moors|loads|unloads|leaves) ([^ ]+)", line)
    if not m:
        fail(f"line {n}: cannot read {line!r}")
    stamp, ship, event, what = m.groups()
    try:
        t = datetime.strptime(stamp, "%Y-%m-%d %H:%M")
    except ValueError:
        fail(f"line {n}: bad time {stamp!r}")
    if prev is not None and t < prev:
        fail(f"line {n}: {stamp} is earlier than the line before it")
    first, prev = first or t, t
    if ship not in ships:
        fail(f"line {n}: ship {ship} is not in the harbour file")
    stay = moored.get(ship)
    if event == "moors":
        if stay:
            fail(f"line {n}: {ship} is already moored at {stay['berth']}")
        if what not in berths:
            fail(f"line {n}: berth {what} is not in the harbour file")
        if any(s["berth"] == what for s in moored.values()):
            fail(f"line {n}: berth {what} is taken")
        if ships[ship]["metres"] > berths[what]["metres"]:
            fail(f"line {n}: {ship} is longer than berth {what}")
        moored[ship] = {"ship": ship, "berth": what, "from": t, "tonnes": 0}
        stays.append(moored[ship])
        peak = max(peak, len(moored))
        continue
    if not stay:
        fail(f"line {n}: {ship} {event} but is not moored")
    if event == "leaves":
        if what != stay["berth"]:
            fail(f"line {n}: {ship} leaves {what} but is moored at {stay['berth']}")
        mins = int((t - stay["from"]).total_seconds()) // 60
        if mins == 0:
            fail(f"line {n}: a stay of no minutes")
        part = berths[what]["hourly"] * ((mins + 59) // 60)
        if mins > 1440:
            part = part * 9 // 10
        stay["mins"], stay["dues"] = mins, part + 2 * stay["tonnes"]
        del moored[ship]
        continue
    if not re.fullmatch(r"[0-9]+", what) or int(what) == 0:
        fail(f"line {n}: bad tonnes {what!r}")
    stay["tonnes"] += int(what)
    aboard[ship] += int(what) if event == "loads" else -int(what)
    if not 0 <= aboard[ship] <= ships[ship]["hold"]:
        fail(f"line {n}: {ship} cannot have {aboard[ship]} tonnes aboard, its hold takes {ships[ship]['hold']}")
if moored:
    fail(f"{', '.join(moored)} never left")
if not stays:
    fail("no stays in the log")

span = int((prev - first).total_seconds()) // 60
for b in berths:
    own = [s for s in stays if s["berth"] == b]
    mins = sum(s["mins"] for s in own)
    tenths = (2000 * mins + span) // (2 * span)
    print(f"berth {b} {len(own)} stays {mins} minutes {tenths // 10}.{tenths % 10}%")
for name in ships:
    own = [s for s in stays if s["ship"] == name]
    print(f"ship {name} {len(own)} stays dues {sum(s['dues'] for s in own)} aboard {aboard[name]}")
for owner in sorted({s["owner"] for s in ships.values()}):
    own = [s for s in stays if ships[s["ship"]]["owner"] == owner]
    print(f"owner {owner} {len(own)} stays {sum(s['tonnes'] for s in own)} tonnes dues {sum(s['dues'] for s in own)}")
top = max(stays, key=lambda s: s["mins"])
print(f"longest {top['ship']} {top['berth']} {top['mins']}")
print(f"peak {peak}")
print(f"total {sum(s['dues'] for s in stays)}")
