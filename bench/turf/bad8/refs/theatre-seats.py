# Theatre seats: sold and free seats per row, takings, largest booking. Fails loudly on any record it cannot read.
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
if not isinstance(data, dict):
    fail("expected a JSON object")
rows, fares, bookings = data.get("rows"), data.get("fares"), data.get("bookings")
if not isinstance(rows, list):
    fail("missing rows list")
if not isinstance(fares, dict):
    fail("missing fares object")
if not isinstance(bookings, list):
    fail("missing bookings list")
size, taken = {}, {}
for i, r in enumerate(rows, 1):
    if not isinstance(r, dict) or not text(r.get("row")):
        fail(f"row {i}: missing row name")
    if r["row"] in size:
        fail(f"row {i}: row {r['row']} is listed twice")
    if not whole(r.get("seats")) or r["seats"] < 1:
        fail(f"row {i}: bad number of seats {r.get('seats')!r}")
    size[r["row"]] = r["seats"]
    taken[r["row"]] = {}
for k, v in fares.items():
    if not whole(v) or v < 0:
        fail(f"fare {k}: bad price {v!r}")
takings, best = 0, None
for i, b in enumerate(bookings, 1):
    if not isinstance(b, dict):
        fail(f"booking {i}: expected an object")
    if not text(b.get("name")):
        fail(f"booking {i}: missing name")
    row, a, z, fare = b.get("row"), b.get("first"), b.get("last"), b.get("fare")
    if not text(row) or row not in size:
        fail(f"booking {i}: row {row!r} is not one of the rows")
    if not text(fare) or fare not in fares:
        fail(f"booking {i}: fare {fare!r} is not one of the fares")
    if not whole(a):
        fail(f"booking {i}: missing or bad first seat {a!r}")
    if not whole(z):
        fail(f"booking {i}: missing or bad last seat {z!r}")
    if a > z:
        fail(f"booking {i}: first seat {a} is after last seat {z}")
    if a < 1 or z > size[row]:
        fail(f"booking {i}: seats {a} to {z} are not all in row {row}, which has seats 1 to {size[row]}")
    for s in range(a, z + 1):
        if s in taken[row]:
            fail(f"booking {i}: seat {s} in row {row} is already sold in booking {taken[row][s]}")
        taken[row][s] = i
    n = z - a + 1
    takings += n * fares[fare]
    if best is None or (-n, b["name"]) < best:
        best = (-n, b["name"])
if best is None:
    fail("no bookings, there is no largest booking")
for r in size:
    print(r, len(taken[r]), size[r] - len(taken[r]))
print(f"takings {takings // 100}.{takings % 100:02d}")
print("largest", best[1], -best[0])
