// Club books: closing balance per account, result of the year, bank movements per month, entries the bank has not handled.
// Groups the journal into entries, checks each one whole, then books them. Stops on anything it cannot trust.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
function read(path: string): string {
  try {
    const s = new TextDecoder("utf-8", { fatal: true }).decode(Deno.readFileSync(path));
    return s.includes("\ufffd") ? fail(`${path}: damaged characters`) : s;
  } catch (e) {
    return fail(`cannot read ${path}: ${e}`);
  }
}
function table(path: string, header: string): string[][] {
  const [head, ...rows] = read(path).replace(/\n$/, "").split("\n");
  if (head !== header) fail(`${path}: unexpected header ${head}`);
  const width = header.split(",").length;
  return rows.map((r) => r.split(",")).map((f) => f.length === width && f.every((x) => x !== "") ? f : fail(`${path}: cannot read ${f.join(",")}`));
}
function day(s: unknown): number {
  const ms = typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) ? Date.parse(s + "T00:00:00Z") : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== s) fail(`bad date ${s}`);
  return ms / 86400000;
}
const cents = (s: string) => /^-?\d+\.\d\d$/.test(s) ? Number(s.replace(".", "")) || 0 : fail(`bad amount ${s}`);
const euros = (c: number) => ((c || 0) / 100).toFixed(2);

if (Deno.args.length !== 3) fail("expected three files: accounts, journal, statement");
// deno-lint-ignore no-explicit-any
let doc: any = null;
try {
  doc = JSON.parse(read(Deno.args[0]));
} catch (e) {
  fail(`${Deno.args[0]}: ${e}`);
}
type Account = { name: string; kind: string; sign: number; cents: number };
type Entry = { no: number; date: string; lines: { account: Account; amount: number }[]; bank: number; wait: number | null };
const accounts = new Map<string, Account>();
if (!Array.isArray(doc?.accounts)) fail("missing list of accounts");
const from = day(doc.from), to = day(doc.to);
for (const a of doc.accounts) {
  if (typeof a?.account !== "string" || !a.account || !Number.isSafeInteger(a.cents)) fail(`cannot read the account ${JSON.stringify(a)}`);
  if (accounts.has(a.account)) fail(`account ${a.account} is listed twice`);
  if (!["asset", "liability", "equity", "income", "expense"].includes(a.kind)) fail(`unexpected kind ${a.kind}`);
  if (/^(income|expense)$/.test(a.kind) && a.cents !== 0) fail(`${a.account}: unexpected opening balance`);
  accounts.set(a.account, { name: a.account, kind: a.kind, sign: /^(asset|expense)$/.test(a.kind) ? 1 : -1, cents: a.cents });
}
const all = [...accounts.values()], bank = accounts.get(doc.bank);
if (!bank || bank.kind !== "asset") fail("missing or bad bank account");
if (from > to) fail("bad year");
if (all.reduce((s, a) => s + a.sign * a.cents, 0) !== 0) fail("the opening balances cannot be right: the two sides differ");
let balance = bank.cents;

const entries: Entry[] = [];
for (const [no, date, name, debit, credit] of table(Deno.args[1], "entry,date,account,debit,credit")) {
  if (no !== String(entries.length)) {
    if (no !== String(entries.length + 1)) fail(`expected entry ${entries.length + 1}, got ${no}`);
    entries.push({ no: Number(no), date, lines: [], bank: 0, wait: null });
  }
  const e = entries[entries.length - 1], account = accounts.get(name) ?? fail(`entry ${no}: unexpected account ${name}`);
  const [d, c] = [cents(debit), cents(credit)];
  if (date !== e.date) fail(`entry ${no}: unexpected second date ${date}`);
  if (d < 0 || c < 0 || (d > 0) === (c > 0)) fail(`entry ${no}: expected either a debit or a credit`);
  e.lines.push({ account, amount: d - c });
}
for (const e of entries) {
  const at = day(e.date), own = e.lines.filter((l) => l.account === bank);
  if (at < from || at > to) fail(`entry ${e.no}: ${e.date} is an unexpected date for this year`);
  if (own.length > 1) fail(`entry ${e.no}: unexpected second bank line`);
  if (e.lines.length < 2 || e.lines.reduce((s, l) => s + l.amount, 0) !== 0) fail(`entry ${e.no}: bad entry, debit and credit differ`);
  e.bank = own[0]?.amount ?? 0;
  for (const { account, amount } of e.lines) account.cents += account.sign * amount;
}
let last = -Infinity;
for (const [date, no, amount, after] of table(Deno.args[2], "date,entry,amount,balance")) {
  const d = day(date), e = entries.find((x) => String(x.no) === no) ?? fail(`statement: unexpected entry ${no}`);
  balance += cents(amount);
  if (d < last) fail(`statement: unexpected order at ${date}`);
  if (balance !== cents(after)) fail(`statement: expected ${euros(balance)}, got ${after}`);
  if (e.wait !== null || e.bank === 0 || e.bank !== cents(amount)) fail(`statement: ${amount} cannot be entry ${no}`);
  last = d;
  e.wait = d - day(e.date);
  if (e.wait < 0) fail(`statement: entry ${no} cannot be handled before ${e.date}`);
}

const out = all.map((a) => `${a.name} ${a.kind} ${euros(a.cents)}`);
const total = (kind: string) => all.filter((a) => a.kind === kind).reduce((s, a) => s + a.cents, 0);
out.push(`income ${euros(total("income"))} expense ${euros(total("expense"))} result ${euros(total("income") - total("expense"))}`);
for (const month of [...new Set(entries.map((e) => e.date.slice(0, 7)))].sort()) {
  const own = entries.filter((e) => e.date.startsWith(month)), side = (s: number) => own.reduce((a, e) => a + Math.max(0, s * e.bank), 0);
  out.push(`month ${month} ${own.length} entries in ${euros(side(1))} out ${euros(side(-1))}`);
}
const waiting = entries.filter((e) => e.bank !== 0 && e.wait === null), handled = entries.filter((e) => e.wait !== null);
out.push(...(waiting.length ? waiting.map((e) => `waiting ${e.no} ${e.date} ${euros(e.bank)}`) : ["waiting none"]));
const slow = handled.sort((a, b) => b.wait! - a.wait!)[0];
out.push(slow ? `slowest ${slow.no} ${slow.wait} days` : "slowest none");
const most = all.filter((a) => a.kind === "expense" && a.cents > 0).sort((a, b) => b.cents - a.cents || cmp(a.name, b.name))[0];
out.push(most ? `most spent ${most.name} ${euros(most.cents)}` : "most spent none");
out.push(`bank ${euros(balance)} books ${euros(bank.cents)}`);
console.log(out.join("\n"));
