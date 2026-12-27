# Club books: closing balance and budget per account, result of the year, bank movements per month, entries the bank has not
# handled, bills per supplier, open bills.
# Stops with an error on anything it cannot trust. Money is kept in whole cents.
import json, re, sys
from datetime import date

KINDS = ("asset", "liability", "equity", "income", "expense")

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

def table(path, header):
    rows = [r.split(",") for r in load(path).removesuffix("\n").split("\n")]
    if ",".join(rows[0]) != header:
        fail(f"{path}: unexpected header")
    for i, r in enumerate(rows, 1):
        if len(r) != len(rows[0]) or "" in r:
            fail(f"{path} line {i}: cannot read {','.join(r)!r}")
    return rows[1:]

def day(s):
    try:
        if isinstance(s, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", s):
            return date.fromisoformat(s)
    except ValueError:
        pass
    fail(f"bad date {s!r}")

def cents(s, sign=""):
    if not re.fullmatch(sign + r"[0-9]+\.[0-9]{2}", s):
        fail(f"bad amount {s!r}")
    return int(s.replace(".", ""))

def number(s):
    if not re.fullmatch(r"[1-9][0-9]*", s):
        fail(f"bad entry number {s!r}")
    return int(s)

def euros(c):
    return f"{'-' if c < 0 else ''}{abs(c) // 100}.{abs(c) % 100:02}"

if len(sys.argv) != 5:
    fail("expected four files: accounts, journal, statement, bills")
try:
    doc = json.loads(load(sys.argv[1]))
except ValueError as e:
    fail(f"invalid JSON: {e}")
if not isinstance(doc, dict) or not isinstance(doc.get("accounts"), list):
    fail("missing list of accounts")
first, last, bank = day(doc.get("from")), day(doc.get("to")), doc.get("bank")
accounts, trial = {}, 0
for a in doc["accounts"]:
    if not isinstance(a, dict) or not isinstance(a.get("account"), str) or not a["account"] or a.get("kind") not in KINDS or type(a.get("cents")) is not int:
        fail(f"cannot read the account {a}")
    if a["account"] in accounts:
        fail(f"account {a['account']} is listed twice")
    side = 1 if a["kind"] in ("asset", "expense") else -1
    if a["kind"] in ("income", "expense") and a["cents"] != 0:
        fail(f"{a['account']} cannot start the year with {a['cents']} cents")
    accounts[a["account"]] = {"kind": a["kind"], "side": side, "cents": a["cents"], "budget": a.get("budget")}
    if (a["kind"] == "expense") != (type(a.get("budget")) is int and a["budget"] >= 0) or a["kind"] != "expense" and "budget" in a:
        fail(f"{a['account']}: bad or missing budget")
    trial += side * a["cents"]
if first > last or not isinstance(bank, str) or bank not in accounts or accounts[bank]["kind"] != "asset":
    fail("bad year or bank account")
if trial:
    fail(f"the opening balances are {euros(trial)} apart")
opening = accounts[bank]["cents"]
owed = doc.get("bills")
if not isinstance(owed, str) or owed not in accounts or accounts[owed]["kind"] != "liability" or accounts[owed]["cents"]:
    fail("bad account for the bills")

entries = {}
for no, d, account, debit, credit in table(sys.argv[2], "entry,date,account,debit,credit"):
    no, d, debit, credit = number(no), day(d), cents(debit), cents(credit)
    if no not in entries:
        if no != len(entries) + 1:
            fail(f"expected entry {len(entries) + 1}, got {no}")
        entries[no] = {"date": d, "sum": 0, "lines": 0, "bank": 0, "owed": 0, "bills": []}
    e = entries[no]
    if no != len(entries) or e["date"] != d or not first <= d <= last:
        fail(f"entry {no}: bad date or place in the journal")
    if (debit == 0) == (credit == 0):
        fail(f"entry {no}: expected a debit or a credit")
    if account not in accounts:
        fail(f"entry {no}: account {account} is not in the accounts file")
    if account == bank:
        if e["bank"]:
            fail(f"entry {no}: unexpected second line for the bank")
        e["bank"] = debit - credit
    if account == owed:
        if e["owed"]:
            fail(f"entry {no}: unexpected second line for {owed}")
        e["owed"] = credit - debit
    e["sum"] += debit - credit
    e["lines"] += 1
    accounts[account]["cents"] += accounts[account]["side"] * (debit - credit)
for no, e in entries.items():
    if e["sum"] or e["lines"] < 2:
        fail(f"entry {no}: debit and credit are {euros(e['sum'])} apart")

balance, prev, handled = opening, None, {}
for d, no, amount, after in table(sys.argv[3], "date,entry,amount,balance"):
    d, no, amount, after = day(d), number(no), cents(amount, "-?"), cents(after, "-?")
    if prev and d < prev:
        fail(f"statement: {d} is earlier than the line before it")
    prev, balance = d, balance + amount
    if after != balance:
        fail(f"statement: expected balance {euros(balance)} on {d}, got {euros(after)}")
    if no not in entries or no in handled or entries[no]["bank"] != amount or amount == 0:
        fail(f"statement: {euros(amount)} on {d} cannot be entry {no}")
    if d < entries[no]["date"]:
        fail(f"statement: entry {no} is handled before its date")
    handled[no] = (d - entries[no]["date"]).days

bills, numbers = {}, set()
for ref, supplier, number_, d, due, currency, amount, booked, paid in table(sys.argv[4], "bill,supplier,number,date,due,currency,amount,booked,paid"):
    d, due, amount = day(d), day(due), cents(amount)
    if ref in bills or (supplier, number_) in numbers:
        fail(f"bill {ref}: {supplier} {number_} is listed twice")
    if due < d or currency != "EUR" or amount == 0:
        fail(f"bill {ref}: unexpected due date, currency or amount")
    e = entries.get(number(booked))
    if not e or e["owed"] != amount or e["bills"] or e["date"] < d:
        fail(f"bill {ref}: entry {booked} cannot be the one that books it")
    e["bills"].append(ref)
    bills[ref] = {"supplier": supplier, "due": due, "amount": amount, "booked": e["date"], "paid": None}
    numbers.add((supplier, number_))
    if paid != "-":
        p = entries.get(number(paid))
        if not p or p["owed"] >= 0 or p["date"] < e["date"] or any(bills[b]["supplier"] != supplier for b in p["bills"]):
            fail(f"bill {ref}: entry {paid} cannot be the one that pays it")
        p["bills"].append(ref)
        bills[ref]["paid"] = p["date"]
for no, e in entries.items():
    if abs(e["owed"]) != sum(bills[b]["amount"] for b in e["bills"]):
        fail(f"entry {no}: {euros(abs(e['owed']))} on {owed} is not what its bills add up to")

for name, a in accounts.items():
    more = f" budget {euros(a['budget'])} left {euros(a['budget'] - a['cents'])}" if a["kind"] == "expense" else ""
    print(f"{name} {a['kind']} {euros(a['cents'])}{more}")
kind = {k: sum(a["cents"] for a in accounts.values() if a["kind"] == k) for k in KINDS}
print(f"income {euros(kind['income'])} expense {euros(kind['expense'])} result {euros(kind['income'] - kind['expense'])}")
for month in sorted({f"{e['date']:%Y-%m}" for e in entries.values()}):
    own = [e["bank"] for e in entries.values() if f"{e['date']:%Y-%m}" == month]
    print(f"month {month} {len(own)} entries in {euros(sum(b for b in own if b > 0))} out {euros(-sum(b for b in own if b < 0))}")
waiting = [(no, e) for no, e in entries.items() if e["bank"] and no not in handled]
print("\n".join(f"waiting {no} {e['date']} {euros(e['bank'])}{' for ' + ' '.join(e['bills']) if e['owed'] < 0 else ''}" for no, e in waiting) or "waiting none")
slow = min(handled, key=lambda no: (-handled[no], no), default=None)
print(f"slowest {slow} {handled[slow]} days" if slow else "slowest none")
spent = sorted((-a["cents"], name) for name, a in accounts.items() if a["kind"] == "expense" and a["cents"] > 0)
print(f"most spent {spent[0][1]} {euros(-spent[0][0])}" if spent else "most spent none")
for s in sorted({b["supplier"] for b in bills.values()}):
    own = [b for b in bills.values() if b["supplier"] == s]
    print(f"supplier {s} {len(own)} bills {euros(sum(b['amount'] for b in own))} open {euros(sum(b['amount'] for b in own if not b['paid']))}")
latest = max(e["date"] for e in entries.values())
unpaid = sorted((b["due"], i, ref) for i, (ref, b) in enumerate(bills.items()) if not b["paid"])
for due, _, ref in unpaid:
    print(f"due {due} {ref} {bills[ref]['supplier']} {euros(bills[ref]['amount'])}{' late' if due < latest else ''}")
if not unpaid:
    print("due none")
done = [b for b in bills.values() if b["paid"]]
print(f"paid {len(done)} bills {sum(b['paid'] > b['due'] for b in done)} late")
print(f"bank {euros(balance)} books {euros(accounts[bank]['cents'])}")
