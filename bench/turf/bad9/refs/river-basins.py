# River basins: rivers and kilometres per basin, longest way to the sea. Fails loudly on any record it cannot read.
import json, sys

def fail(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)

def whole(v):
    return isinstance(v, int) and not isinstance(v, bool)

def text(v):
    return isinstance(v, str) and v != ""

if len(sys.argv) < 2:
    fail("missing argument")
try:
    data = json.loads(sys.argv[1])
except ValueError as e:
    fail(f"invalid JSON: {e}")
if not isinstance(data, dict) or not isinstance(data.get("rivers"), list):
    fail("missing rivers list")
rivers = {}
for i, r in enumerate(data["rivers"], 1):
    if not isinstance(r, dict) or not text(r.get("name")):
        fail(f"river {i}: missing name")
    name = r["name"]
    if name in rivers:
        fail(f"river {i}: {name} is listed twice")
    if not whole(r.get("km")) or r["km"] < 1:
        fail(f"river {i}: missing or bad length {r.get('km')!r}")
    if "into" not in r or "at" not in r:
        fail(f"river {i}: missing into or at")
    if r["into"] is None:
        if r["at"] is not None:
            fail(f"river {i}: {name} joins at {r['at']!r} but flows into no river")
    else:
        if not text(r["into"]):
            fail(f"river {i}: bad into {r['into']!r}")
        if not whole(r["at"]) or r["at"] < 0:
            fail(f"river {i}: missing or bad at {r['at']!r}")
    rivers[name] = r
if not rivers:
    fail("no rivers, there is no longest way")
for name, r in rivers.items():
    if r["into"] is not None:
        if r["into"] not in rivers:
            fail(f"{name} flows into {r['into']}, which is not one of the rivers")
        if r["at"] > rivers[r["into"]]["km"]:
            fail(f"{name} joins {r['into']} at {r['at']} km, but that river is {rivers[r['into']]['km']} km long")
basins = {n: [0, 0] for n, r in rivers.items() if r["into"] is None}
best = None
for name, r in rivers.items():
    way, cur, seen = r["km"], r, {name}
    while cur["into"] is not None:
        nxt = cur["into"]
        if nxt in seen:
            fail(f"{name} never reaches the sea, it flows in a loop through {nxt}")
        seen.add(nxt)
        way += rivers[nxt]["km"] - cur["at"]
        cur = rivers[nxt]
    basins[cur["name"]][0] += 1
    basins[cur["name"]][1] += r["km"]
    if best is None or (-way, name) < best:
        best = (-way, name)
for name, (n, km) in basins.items():
    print(name, n, km)
print("longest", best[1], -best[0])
