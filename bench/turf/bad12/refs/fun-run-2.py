# Fun run: places, times (with penalties) and pace per race, fastest legs, age classes, who stopped or was sent off, distance per club.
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

def parse(path):
    try:
        return json.loads(load(path))
    except ValueError as e:
        fail(f"{path}: invalid JSON: {e}")

if len(sys.argv) != 5:
    fail("expected four files: course, runners, reads, penalties")
doc = parse(sys.argv[1])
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

year, classes = whole(doc, "year", 1900), []
for c in objects(doc, "classes"):
    if c.get("sex") not in ("w", "m") or name(c, "class") in [k["class"] for k in classes]:
        fail(f"bad sex or repeated class in {c}")
    classes.append({"class": c["class"], "sex": c["sex"], "from": whole(c, "from", 0), "to": whole(c, "to", 0) if "to" in c else None})
for sex in "wm":
    age = 0
    for c in sorted((c for c in classes if c["sex"] == sex), key=lambda c: c["from"]):
        if age is None or c["from"] != age or (c["to"] is not None and c["to"] < age):
            fail(f"class {c['class']}: the ages of the classes for {sex} have a gap or an overlap")
        age = None if c["to"] is None else c["to"] + 1
    if age is not None:
        fail(f"no class for {sex} from age {age} on")

rows = list(csv.reader(load(sys.argv[2]).splitlines(), strict=True))
if not rows or rows[0] != ["bib", "race", "name", "club", "sex", "born"]:
    fail("unexpected header in the runners file")
runners = {}
for i, row in enumerate(rows[1:], 2):
    if len(row) != 6 or any(not f.strip() or re.fullmatch(r"#(N/A|[A-Z0-9/]+[!?])", f) for f in row):
        fail(f"runners line {i}: cannot read {row}")
    bib = number(row[0], f"runners line {i}")
    if bib in runners:
        fail(f"bib {bib} is listed twice")
    if row[1] not in races:
        fail(f"runners line {i}: race {row[1]} is not in the course file")
    if row[4] not in ("w", "m") or not re.fullmatch(r"[0-9]{4}", row[5]) or not 2 <= year - int(row[5]) <= 110:
        fail(f"runners line {i}: unexpected sex or year of birth in {row}")
    age = year - int(row[5])
    group = next(c["class"] for c in classes if c["sex"] == row[4] and c["from"] <= age and (c["to"] is None or age <= c["to"]))
    runners[bib] = {"bib": bib, "race": row[1], "name": row[2], "club": row[3], "class": group, "times": [], "given": 0, "extra": 0, "out": None}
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

given = parse(sys.argv[4])
given = given.get("penalties") if isinstance(given, dict) else None
if not isinstance(given, list) or not all(isinstance(p, dict) for p in given):
    fail("missing list of penalties")
prev, sent_off = 0, []
for i, p in enumerate(given, 1):
    where = f"penalty {i}"
    t, x = seconds(p.get("time"), where), runners.get(whole(p, "bib", 1))
    if t < prev:
        fail(f"{where}: earlier than the one before it")
    prev = t
    if not x:
        fail(f"{where}: bib {p['bib']} is not in the runners file")
    if x["out"] is not None:
        fail(f"{where}: bib {x['bib']} was already out")
    if not x["times"] or t < x["times"][0] or (len(x["times"]) == len(races[x["race"]]["points"]) and t > x["times"][-1]):
        fail(f"{where}: bib {x['bib']} was not on the course at {p['time']}")
    x["given"] += 1
    if p.get("kind") == "out" and "seconds" not in p:
        if t < x["times"][-1]:
            fail(f"{where}: bib {x['bib']} is out, but was timed after that")
        x["out"] = p["time"]
        sent_off.append(x)
    elif p.get("kind") == "time":
        if x["given"] > 2:
            fail(f"{where}: expected the third penalty of bib {x['bib']} to be out")
        x["extra"] += whole(p, "seconds", 1)
    else:
        fail(f"{where}: unexpected kind or seconds in {p}")

results = []
for race, r in races.items():
    own = [x for x in runners.values() if x["race"] == race]
    done = sorted((x["times"][-1] - r["start"] + x["extra"], x["bib"], x) for x in own if len(x["times"]) == len(r["points"]))
    print(f"race {race} {len(own)} entered {sum(bool(x['times']) for x in own)} started {len(done)} finished {sum(x['out'] is not None for x in own)} out")
    for t, _, x in done:
        place = 1 + sum(o[0] < t for o in done)
        results.append(f"{race} {place} {x['name']} ({x['club']}) {x['class']} {clock(t)} {clock(t * 1000 // r['metres'], False)}/km" + (f" +{x['extra']}" if x["extra"] else ""))
    for k, (point, _) in enumerate(r["points"]):
        legs = [(x["times"][k] - (x["times"][k - 1] if k else r["start"]), x["bib"]) for x in own if len(x["times"]) > k]
        results.append(f"leg {race} {point} " + (f"{min(legs)[1]} {min(legs)[0]}" if legs else "none"))
    for c in classes:
        best = [(t, x["name"]) for t, _, x in done if x["class"] == c["class"]]
        if best:
            results.append(f"class {race} {c['class']} {len(best)} finished {best[0][1]} {clock(best[0][0])}")
print("\n".join(results))
stopped = [x for x in runners.values() if x["out"] is None and 0 < len(x["times"]) < len(races[x["race"]]["points"])]
for x in stopped:
    print(f"stopped {x['bib']} {x['name']} at {races[x['race']]['points'][len(x['times']) - 1][0]}")
if not stopped:
    print("stopped none")
for x in sent_off:
    print(f"out {x['bib']} {x['name']} at {x['out']} after {races[x['race']]['points'][len(x['times']) - 1][0]}")
if not sent_off:
    print("out none")
for club in sorted({x["club"] for x in runners.values()}):
    own = [x for x in runners.values() if x["club"] == club]
    print(f"club {club} {len(own)} entered {sum(m for x in own for _, m in races[x['race']]['points'][:len(x['times'])])} metres")
print(f"penalties {len(given) - len(sent_off)} {sum(x['extra'] for x in runners.values())} seconds")
print(f"reads {len(lines)}")
