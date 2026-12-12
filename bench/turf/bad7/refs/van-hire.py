# Van hire: hires and billed days per van, late returns, longest hire. Fails loudly on any record it cannot read.
import calendar, datetime, json, re, sys

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def stamp(h, key, where):
    t = h.get(key)
    if not isinstance(t, str):
        fail(f"{where}: missing or bad {key} time {json.dumps(t)}")
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}", t):
        fail(f"{where}: bad {key} time {t!r}")
    try:
        dt = datetime.datetime.strptime(t, "%Y-%m-%dT%H:%M")
    except ValueError:
        fail(f"{where}: impossible {key} time {t!r}")
    return calendar.timegm(dt.timetuple()) // 60

if len(sys.argv) < 2:
    fail("missing argument")
try:
    data = json.loads(sys.argv[1])
except ValueError as e:
    fail(f"invalid JSON: {e}")
if not isinstance(data, dict):
    fail("expected a JSON object")
vans, hires = data.get("vans"), data.get("hires")
if not isinstance(vans, list) or not all(isinstance(v, str) and v for v in vans):
    fail("missing or bad vans list")
if len(set(vans)) != len(vans):
    fail("a van is listed twice")
if not isinstance(hires, list):
    fail("missing hires list")
per = {v: [] for v in vans}
rows = []
for i, h in enumerate(hires, 1):
    w = f"hire {i}"
    if not isinstance(h, dict):
        fail(f"{w}: expected an object")
    if not isinstance(h.get("customer"), str) or h["customer"] == "":
        fail(f"{w}: missing customer")
    if not isinstance(h.get("van"), str) or h["van"] not in per:
        fail(f"{w}: van {json.dumps(h.get('van'))} is not one of the vans")
    o, d, b = stamp(h, "out", w), stamp(h, "due", w), stamp(h, "back", w)
    if b <= o:
        fail(f"{w}: comes back at {h['back']}, not after it goes out at {h['out']}")
    if d <= o:
        fail(f"{w}: due back at {h['due']}, not after it goes out at {h['out']}")
    r = {"c": h["customer"], "van": h["van"], "o": o, "d": d, "b": b, "i": i}
    per[h["van"]].append(r)
    rows.append(r)
if not rows:
    fail("no hires, there is no longest hire")
for v, rs in per.items():
    rs.sort(key=lambda r: r["o"])
    for a, b in zip(rs, rs[1:]):
        if b["o"] < a["b"]:
            fail(f"hire {b['i']}: {v} goes out before hire {a['i']} brings it back")
for v in vans:
    rs = per[v]
    print(v, len(rs), sum(-(-(r["b"] - r["o"]) // 1440) for r in rs))
print("late", sum(1 for r in rows if r["b"] > r["d"]))
top = min(rows, key=lambda r: (-(r["b"] - r["o"]), r["c"]))
m = top["b"] - top["o"]
print("longest", top["c"], f"{m // 60}:{m % 60:02d}")
