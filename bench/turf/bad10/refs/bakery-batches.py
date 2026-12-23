# Bakery batches: good pieces, cost and margin per recipe, pieces per day, use of ingredients and what to buy.
# Stops with an error on anything it cannot trust. Costs are exact fractions of cents until they are rounded.
import json, re, sys
from datetime import date
from fractions import Fraction

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def load(path):
    try:
        with open(path, encoding="utf-8", newline="") as f:
            return f.read()
    except (OSError, UnicodeDecodeError) as e:
        fail(f"cannot read {path}: {e}")

def table(path, header):
    lines = load(path).split("\n")
    if lines[-1] == "":
        lines.pop()
    if not lines or lines[0] != header:
        fail(f"{path}: expected the header {header}")
    for n, line in enumerate(lines[1:], 2):
        f = line.split(",")
        if len(f) != header.count(",") + 1 or "" in f:
            fail(f"{path} line {n}: expected {header.count(',') + 1} filled fields")
        yield f"{path} line {n}", f

def whole(s, low, where):
    if not re.fullmatch(r"[0-9]+", s) or int(s) < low:
        fail(f"{where}: bad number {s!r}")
    return int(s)

def member(obj, key, kind, where):
    v = obj.get(key) if isinstance(obj, dict) else None
    if type(v) is not kind or v == "" or (kind is int and v < 1):
        fail(f"{where}: bad or missing {key!r}")
    return v

def euros(c):
    return f"{'-' if c < 0 else ''}{abs(c) // 100}.{abs(c) % 100:02d}"

if len(sys.argv) != 4:
    fail("expected three files: recipes, ingredients, batches")

stock = {}
for where, (item, unit, pack, price, have, minimum) in table(sys.argv[2], "item,unit,pack,price,stock,minimum"):
    if item in stock:
        fail(f"{where}: {item} is listed twice")
    if unit not in ("g", "ml", "pc"):
        fail(f"{where}: unknown unit {unit!r}")
    if not re.fullmatch(r"[0-9]+\.[0-9]{2}", price) or float(price) == 0:
        fail(f"{where}: bad price {price!r}")
    stock[item] = {"unit": unit, "pack": whole(pack, 1, where), "price": int(price.replace(".", "")),
                   "stock": whole(have, 0, where), "min": whole(minimum, 0, where), "used": 0}

try:
    doc = json.loads(load(sys.argv[1]))
except ValueError as e:
    fail(f"{sys.argv[1]}: invalid JSON: {e}")
recipes = {}
for i, r in enumerate(member(doc, "recipes", list, "recipes file"), 1):
    where = f"recipe {i}"
    name = member(r, "name", str, where)
    if name in recipes:
        fail(f"{where}: {name} is listed twice")
    items = {}
    for x in member(r, "items", list, where):
        item, amount, unit = member(x, "item", str, where), member(x, "amount", int, where), member(x, "unit", str, where)
        if item in items:
            fail(f"{name}: {item} is listed twice")
        if item not in stock:
            fail(f"{name}: {item} is not in the ingredients file")
        if unit != stock[item]["unit"]:
            fail(f"{name}: {item} is in {unit}, but in {stock[item]['unit']} in the ingredients file")
        items[item] = amount
    recipes[name] = {"pieces": member(r, "pieces", int, where), "cents": member(r, "cents", int, where),
                     "items": items, "batches": 0, "good": 0, "cost": Fraction(0)}

ids, days = set(), {}
for where, (bid, on, name, runs, baked, burnt, good) in table(sys.argv[3], "batch,date,recipe,runs,baked,burnt,good"):
    if bid in ids:
        fail(f"{where}: batch {bid} is listed twice")
    ids.add(bid)
    try:
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", on):
            raise ValueError
        date.fromisoformat(on)
    except ValueError:
        fail(f"{where}: bad date {on!r}")
    if name not in recipes:
        fail(f"{where}: no recipe is called {name}")
    r = recipes[name]
    runs, baked, burnt, good = whole(runs, 1, where), whole(baked, 1, where), whole(burnt, 0, where), whole(good, 0, where)
    if baked != runs * r["pieces"]:
        fail(f"{where}: {runs} runs of {name} do not make {baked} pieces")
    if good != baked - burnt:
        fail(f"{where}: {baked} baked and {burnt} burnt do not leave {good} good")
    r["batches"] += 1
    r["good"] += good
    d = days.setdefault(on, [0, 0, 0])
    d[0] += 1
    d[1] += good
    d[2] += burnt
    for item, amount in r["items"].items():
        s = stock[item]
        s["used"] += runs * amount
        r["cost"] += Fraction(runs * amount * s["price"], s["pack"])
        if s["used"] > s["stock"]:
            fail(f"{where}: batch {bid} needs more {item} than there is")
if not ids:
    fail("no batches")

for name, r in recipes.items():
    r["cost"] = int((r["cost"] + Fraction(1, 2)) // 1)
    r["margin"] = r["good"] * r["cents"] - r["cost"]
    print(f"{name}: {r['batches']} batches, {r['good']} good, cost {euros(r['cost'])}, margin {euros(r['margin'])}")
for on in sorted(days):
    print(f"{on}: {days[on][0]} batches, {days[on][1]} good, {days[on][2]} burnt")
buy, bill = [], 0
for item, s in stock.items():
    left = s["stock"] - s["used"]
    print(f"{item}: used {s['used']} {s['unit']}, left {left} {s['unit']}")
    if left < s["min"]:
        packs = -((left - s["min"]) // s["pack"])
        bill += packs * s["price"]
        buy.append(f"buy {item}: {packs} packs, {euros(packs * s['price'])}")
print("\n".join(buy or ["buy nothing"]))
best = min(recipes, key=lambda k: (-recipes[k]["margin"], k))
print(f"best {best}")
print(f"total cost {euros(sum(r['cost'] for r in recipes.values()))}, margin {euros(sum(r['margin'] for r in recipes.values()))}, to buy {euros(bill)}")
