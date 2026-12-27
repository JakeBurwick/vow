# Flock book: animals per breed, litters per ewe, lambs per ram, wool, daily gain, sales, heaviest animal, waiting times after medicine.
# Stops with an error on anything it cannot trust.
import re, sys
from datetime import date, timedelta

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
    return text.removesuffix("\n").split("\n")

def day(s, where):
    try:
        if re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", s):
            return date.fromisoformat(s)
    except ValueError:
        pass
    fail(f"{where}: bad date {s!r}")

def scaled(s, pattern, where):
    if not re.fullmatch(pattern, s) or int(s.replace(".", "")) == 0:
        fail(f"{where}: bad number {s!r}")
    return int(s.replace(".", ""))

if len(sys.argv) != 4:
    fail("expected three files: flock, diary, pairings")
rows = load(sys.argv[1])
if rows[0] != "tag,sex,born,mother,breed,status":
    fail(f"unexpected header {rows[0]!r}")
flock = {}
for i, row in enumerate(rows[1:], 2):
    f = row.split(",")
    if len(f) != 6 or any(not x.strip() or x.startswith("#") for x in f):
        fail(f"flock line {i}: cannot read {row!r}")
    tag, sex, born, mother, breed, status = f
    if not re.fullmatch(r"[0-9]{2}-[0-9]{2,}", tag) or tag in flock:
        fail(f"flock line {i}: bad or repeated tag {tag!r}")
    if sex not in ("ewe", "ram") or status not in ("alive", "sold", "dead"):
        fail(f"flock line {i}: unexpected sex or status in {row!r}")
    flock[tag] = {"sex": sex, "born": day(born, f"flock line {i}"), "mother": mother, "breed": breed, "status": status,
                  "now": "alive", "weights": [], "free": None, "lambs": []}
for tag, a in flock.items():
    if a["mother"] == "-":
        continue
    m = flock.get(a["mother"])
    if not m or m["sex"] != "ewe" or m["born"] >= a["born"]:
        fail(f"{tag}: {a['mother']} cannot be its mother")
    m["lambs"].append(a["born"])
for tag, a in flock.items():
    litters = set(a["lambs"])
    if len({d.year for d in litters}) != len(litters):
        fail(f"{tag}: two litters in one year")

rows, pairs = load(sys.argv[3]), []
if rows[0] != "ram,from,to,ewes":
    fail(f"unexpected header {rows[0]!r}")
for i, row in enumerate(rows[1:], 2):
    where, f = f"pairings line {i}", row.split(",")
    if len(f) != 4:
        fail(f"{where}: cannot read {row!r}")
    p = {"ram": f[0], "from": day(f[1], where), "to": day(f[2], where), "ewes": f[3].split(" ")}
    if p["from"] > p["to"] or len(set(p["ewes"])) != len(p["ewes"]):
        fail(f"{where}: bad days or a ewe named twice in {row!r}")
    for tag, sex in [(p["ram"], "ram")] + [(e, "ewe") for e in p["ewes"]]:
        if tag not in flock or flock[tag]["sex"] != sex:
            fail(f"{where}: {tag} is not a {sex} of the flock file")
        if (p["from"] - flock[tag]["born"]).days < 100:
            fail(f"{where}: {tag} cannot be paired, it was born on {flock[tag]['born']}")
        for q in pairs:
            if (tag == q["ram"] or tag in q["ewes"]) and p["from"] <= q["to"] and q["from"] <= p["to"]:
                fail(f"{where}: {tag} cannot be in two groups at a time")
    pairs.append(p)

def father(ewe, d):
    fits = [p["ram"] for p in pairs if ewe in p["ewes"] and p["from"] <= d - timedelta(140) and p["to"] >= d - timedelta(155)]
    if len(fits) != 1:
        fail(f"{ewe}: expected one pairing for the litter of {d}, found {len(fits)}")
    return fits[0]

litters = [(father(tag, d), tag, d, a["lambs"].count(d)) for tag, a in flock.items() for d in sorted(set(a["lambs"]))]

fleeces = []
sales, lambed, today = [], [], None
for i, line in enumerate(load(sys.argv[2]), 1):
    where, f = f"diary line {i}", line.split(" ")
    if len(f) != (4 if len(f) < 2 else {"died": 3, "sheared": 5}.get(f[1], 4)):
        fail(f"{where}: cannot read {line!r}")
    d, event, tag = day(f[0], where), f[1], f[2]
    if today and d < today:
        fail(f"{where}: earlier than the line before it")
    today = d
    if tag not in flock:
        fail(f"{where}: {tag} is not in the flock file")
    a = flock[tag]
    if d < a["born"] or a["now"] != "alive":
        fail(f"{where}: {tag} was not alive on the farm on {d}")
    if event == "weighed":
        if a["weights"] and a["weights"][-1][0] == d:
            fail(f"{where}: {tag} is weighed twice on {d}")
        a["weights"].append((d, scaled(f[3], r"[0-9]+\.[0-9]", where)))
    elif event == "sheared":
        kg = scaled(f[3], r"[0-9]+\.[0-9]", where)
        if f[4] not in ("fine", "medium", "coarse") or (a["weights"] and 2 * kg > a["weights"][-1][1]):
            fail(f"{where}: unexpected grade, or too much wool for {tag}")
        fleeces.append((tag, kg, f[4]))
    elif event == "treated":
        a["free"] = max(a["free"] or d, d + timedelta(scaled(f[3], r"[0-9]{1,4}", where)))
    elif event == "lambed":
        if a["lambs"].count(d) != scaled(f[3], r"[0-9]+", where) or (tag, d) in lambed:
            fail(f"{where}: the flock file has {a['lambs'].count(d)} lambs of {tag} born on {d}")
        lambed.append((tag, d))
    elif event == "sold":
        if a["free"] and d < a["free"]:
            fail(f"{where}: {tag} cannot be sold before {a['free']}")
        a["now"] = "sold"
        sales.append((tag, d, scaled(f[3], r"[0-9]+\.[0-9]{2}", where)))
    elif event == "died":
        a["now"] = "dead"
    else:
        fail(f"{where}: unexpected event {event!r}")
for p in pairs:
    if p["to"] > today:
        fail(f"{p['ram']}: paired until {p['to']}, after the last line of the diary")
for tag, a in flock.items():
    if a["now"] != a["status"]:
        fail(f"{tag}: {a['status']} in the flock file, {a['now']} in the diary")
    if len(set(a["lambs"])) != sum(t == tag for t, _ in lambed):
        fail(f"{tag}: a litter is missing from the diary")

def kilos(n):
    return f"{n // 10}.{n % 10}"

alive = [a for a in flock.values() if a["now"] == "alive"]
ewes = sum(a["sex"] == "ewe" for a in alive)
gone = [a["now"] for a in flock.values()]
print(f"flock {ewes} ewes {len(alive) - ewes} rams {gone.count('sold')} sold {gone.count('dead')} dead")
for breed in sorted({a["breed"] for a in flock.values()}):
    own = [a for a in flock.values() if a["breed"] == breed]
    print(f"breed {breed} {sum(a['now'] == 'alive' for a in own)} alive {sum(a['mother'] != '-' for a in own)} born here {kilos(sum(kg for t, kg, _ in fleeces if flock[t]['breed'] == breed))} wool")
for tag, a in flock.items():
    if a["lambs"]:
        print(f"ewe {tag} {len(set(a['lambs']))} litters {len(a['lambs'])} lambs last {max(a['lambs'])} by {[l[0] for l in litters if l[1] == tag][-1]}")
for tag in flock:
    if any(p["ram"] == tag for p in pairs):
        own = [n for ram, _, _, n in litters if ram == tag]
        print(f"ram {tag} {len({e for p in pairs if p['ram'] == tag for e in p['ewes']})} ewes {len(own)} litters {sum(own)} lambs")
for tag, a in flock.items():
    if len(a["weights"]) > 1:
        (d0, w0), (d1, w1) = a["weights"][0], a["weights"][-1]
        n = (d1 - d0).days
        print(f"gain {tag} {w0 // 10}.{w0 % 10} to {w1 // 10}.{w1 % 10} {(200 * (w1 - w0) + n) // (2 * n)} g/day")
for tag, d, cents in sales:
    print(f"sold {tag} {cents // 100}.{cents % 100:02} at {(d - flock[tag]['born']).days} days")
weighed = [(tag, a["weights"][-1][1]) for tag, a in flock.items() if a["now"] == "alive" and a["weights"]]
tag, w = max(weighed, key=lambda x: x[1], default=(None, 0))
print(f"heaviest {tag} {w // 10}.{w % 10}" if tag else "heaviest none")
for grade in ("fine", "medium", "coarse"):
    own = [kg for _, kg, g in fleeces if g == grade]
    if own:
        print(f"wool {grade} {len(own)} fleeces {kilos(sum(own))}")
if not fleeces:
    print("wool none")
tag, kg, _ = max(fleeces, key=lambda x: x[1], default=(None, 0, ""))
print(f"best fleece {tag} {kilos(kg)}" if tag else "best fleece none")
waits = [(tag, a["free"]) for tag, a in flock.items() if a["now"] == "alive" and a["free"] and a["free"] > today]
print("\n".join(f"wait {tag} until {d}" for tag, d in waits) or "wait none")
total = sum(c for _, _, c in sales)
print(f"income {total // 100}.{total % 100:02}")
