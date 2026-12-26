# Fun run: places, times and pace per race, fastest legs, who stopped where, distance per club.
# Stops with an error on anything it cannot trust.
import csv, json, re, sys

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def load(path):
    try:
        with open(path, encoding="utf-8", newline="") as f:
            text = f.read()
    except (OSError, UnicodeDecodeError) as e:
        fail(f"cannot read {path}: {e}")
    if "\ufffd" in text:
        fail(f"{path}: damaged characters")
    return text

def seconds(s, where):
    m = re.fullmatch(r"([01][0-9]|2[0-3]):([0-5][0-9]):([0-5][0-9])", s) if isinstance(s, str) else None
    if not m:
        fail(f"{where}: bad time {s!r}")
    h, mi, se = map(int, m.groups())
    return h * 3600 + mi * 60 + se

def number(s, where):
    if not re.fullmatch(r"[1-9][0-9]*", s):
        fail(f"{where}: bad number {s!r}")
    return int(s)

def whole(o, key, low):
    if type(o.get(key)) is not int or o[key] < low:
        fail(f"bad or missing {key!r} in {o}")
    return o[key]

def name(o, key):
    if not isinstance(o.get(key), str) or not o[key]:
        fail(f"bad or missing {key!r} in {o}")
    return o[key]

def objects(o, key):
    v = o.get(key) if isinstance(o, dict) else None
    if not isinstance(v, list) or not v or not all(isinstance(x, dict) for x in v):
        fail(f"bad or missing list {key!r}")
    return v

def clock(s, hours=True):
    return f"{s // 3600}:{s // 60 % 60:02}:{s % 60:02}" if hours else f"{s // 60}:{s % 60:02}"

if len(sys.argv) != 4:
    fail("expected three files: course, runners, reads")
try:
    doc = json.loads(load(sys.argv[1]))
except ValueError as e:
    fail(f"invalid JSON: {e}")
races = {}
for r in objects(doc, "races"):
    race = name(r, "race")
    if race in races:
        fail(f"race {race} is listed twice")
    points = [(name(p, "point"), whole(p, "metres", 1)) for p in objects(r, "points")]
    if len({p for p, _ in points}) != len(points):
        fail(f"race {race} lists a point twice")
    metres = whole(r, "metres", 1)
    if sum(m for _, m in points) != metres:
        fail(f"race {race}: the points do not add up to {metres} metres")
    races[race] = {"start": seconds(r.get("start"), race), "metres": metres, "points": points, "entered": whole(r, "entered", 0)}

rows = list(csv.reader(load(sys.argv[2]).splitlines(), strict=True))
if not rows or rows[0] != ["bib", "race", "name", "club"]:
    fail("unexpected header in the runners file")
runners = {}
for i, row in enumerate(rows[1:], 2):
    if len(row) != 4 or any(not f.strip() or re.fullmatch(r"#(N/A|[A-Z0-9/]+[!?])", f) for f in row):
        fail(f"runners line {i}: cannot read {row}")
    bib = number(row[0], f"runners line {i}")
    if bib in runners:
        fail(f"bib {bib} is listed twice")
    if row[1] not in races:
        fail(f"runners line {i}: race {row[1]} is not in the course file")
    runners[bib] = {"bib": bib, "race": row[1], "name": row[2], "club": row[3], "times": []}
for race, r in races.items():
    n = sum(x["race"] == race for x in runners.values())
    if n != r["entered"]:
        fail(f"race {race}: {r['entered']} entered, but the runners file has {n}")

lines = load(sys.argv[3]).removesuffix("\n").split("\n")
end = re.fullmatch(r"end ([0-9]+)", lines.pop())
if not end or int(end[1]) != len(lines):
    fail(f"bad end line, or not the number of reads it gives ({len(lines)} found)")
prev = 0
for i, line in enumerate(lines, 1):
    f = line.split(" ")
    if len(f) != 3:
        fail(f"reads line {i}: cannot read {line!r}")
    t, bib = seconds(f[0], f"reads line {i}"), number(f[1], f"reads line {i}")
    if t < prev:
        fail(f"reads line {i}: earlier than the line before it")
    prev = t
    if bib not in runners:
        fail(f"reads line {i}: bib {bib} is not in the runners file")
    x = runners[bib]
    r = races[x["race"]]
    k = len(x["times"])
    if k == len(r["points"]) or r["points"][k][0] != f[2]:
        fail(f"reads line {i}: unexpected point {f[2]} for bib {bib}")
    leg = t - (x["times"][-1] if k else r["start"])
    if leg <= 0 or r["points"][k][1] / leg > 12:
        fail(f"reads line {i}: bib {bib} cannot run {r['points'][k][1]} metres in {leg} seconds")
    x["times"].append(t)

results = []
for race, r in races.items():
    own = [x for x in runners.values() if x["race"] == race]
    done = sorted((x["times"][-1] - r["start"], x["bib"], x) for x in own if len(x["times"]) == len(r["points"]))
    print(f"race {race} {len(own)} entered {sum(bool(x['times']) for x in own)} started {len(done)} finished")
    for t, _, x in done:
        place = 1 + sum(o[0] < t for o in done)
        results.append(f"{race} {place} {x['name']} ({x['club']}) {clock(t)} {clock(t * 1000 // r['metres'], False)}/km")
    for k, (point, _) in enumerate(r["points"]):
        legs = [(x["times"][k] - (x["times"][k - 1] if k else r["start"]), x["bib"]) for x in own if len(x["times"]) > k]
        results.append(f"leg {race} {point} " + (f"{min(legs)[1]} {min(legs)[0]}" if legs else "none"))
print("\n".join(results))
stopped = [x for x in runners.values() if 0 < len(x["times"]) < len(races[x["race"]]["points"])]
for x in stopped:
    print(f"stopped {x['bib']} {x['name']} at {races[x['race']]['points'][len(x['times']) - 1][0]}")
if not stopped:
    print("stopped none")
for club in sorted({x["club"] for x in runners.values()}):
    own = [x for x in runners.values() if x["club"] == club]
    print(f"club {club} {len(own)} entered {sum(m for x in own for _, m in races[x['race']]['points'][:len(x['times'])])} metres")
print(f"reads {len(lines)}")
