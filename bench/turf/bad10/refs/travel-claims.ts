// Travel claims: spent and allowance per trip and team, euros per kind, trips over their allowance, largest claim.
// Reads and checks all three files first, then builds the report. Money is in whole cents.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
type Row = { at: string; get: (col: string) => string };
function read(path: string, cols: string[]): Row[] {
  let text = "";
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(Deno.readFileSync(path));
  } catch (e) {
    fail(`cannot read ${path}: ${e}`);
  }
  const [head, ...rest] = text.replace(/\n$/, "").split("\n");
  if (head !== cols.join(",")) fail(`${path}: expected the header ${cols.join(",")}`);
  return rest.map((line, i) => {
    const f = line.split(","), at = `${path} line ${i + 2}`;
    if (f.length !== cols.length) fail(`${at}: expected ${cols.length} fields, got ${f.length}`);
    if (f.some((x) => x === "")) fail(`${at}: empty field`);
    return { at, get: (col) => f[cols.indexOf(col)] };
  });
}
function units(r: Row, col: string, places: number): number {
  const s = r.get(col), m = /^([0-9]+)\.([0-9]+)$/.exec(s);
  if (!m || m[2].length !== places) fail(`${r.at}: bad ${col} ${s}`);
  const v = Number(m[1] + m[2]);
  if (!Number.isSafeInteger(v)) fail(`${r.at}: ${col} is too large`);
  return v;
}
// Days since 1970-01-01.
function dayNo(r: Row, col: string): number {
  const s = r.get(col), ms = /^\d{4}-\d\d-\d\d$/.test(s) ? Date.parse(s + "T00:00:00Z") : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== s) fail(`${r.at}: bad ${col} date ${s}`);
  return ms / 86400000;
}
const euros = (c: number) => (c < 0 ? "-" : "") + (Math.abs(c) / 100).toFixed(2);

if (Deno.args.length !== 3) fail("expected three files: trips, rates, claims");
type Trip = { id: string; person: string; team: string; first: number; last: number; allowance: number };
const trips = new Map<string, Trip>();
for (const r of read(Deno.args[0], ["trip", "person", "team", "start", "end", "daily"])) {
  const id = r.get("trip"), first = dayNo(r, "start"), last = dayNo(r, "end");
  if (trips.has(id)) fail(`${r.at}: trip ${id} is listed twice`);
  if (last < first) fail(`${r.at}: trip ${id} ends before it starts`);
  trips.set(id, { id, person: r.get("person"), team: r.get("team"), first, last, allowance: (last - first + 1) * units(r, "daily", 2) });
}
const byPerson = [...trips.values()].sort((a, b) => cmp(a.person, b.person) || a.first - b.first);
byPerson.forEach((t, i) => {
  const p = byPerson[i - 1];
  if (p && p.person === t.person && t.first <= p.last) fail(`${t.person} is on trips ${p.id} and ${t.id} at the same time`);
});
const rates = new Map<string, number>();
for (const r of read(Deno.args[1], ["currency", "month", "rate"])) {
  const key = `${r.get("currency")} ${r.get("month")}`, rate = units(r, "rate", 4);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.get("month"))) fail(`${r.at}: bad month`);
  if (r.get("currency") === "EUR") fail(`${r.at}: unexpected rate for the euro`);
  if (rates.has(key)) fail(`${r.at}: a second rate for ${key}`);
  if (rate === 0) fail(`${r.at}: bad rate, it is zero`);
  rates.set(key, rate);
}
type Claim = { id: string; trip: Trip; kind: string; cents: number };
const claims: Claim[] = [], seen = new Set<string>();
for (const r of read(Deno.args[2], ["claim", "trip", "date", "kind", "currency", "amount"])) {
  const id = r.get("claim"), trip = trips.get(r.get("trip")), on = dayNo(r, "date"), cur = r.get("currency");
  if (seen.has(id)) fail(`${r.at}: claim ${id} is listed twice`);
  seen.add(id);
  if (!trip) fail(`${r.at}: trip ${r.get("trip")} is not in the trips file`);
  if (on < trip.first || on > trip.last) fail(`${r.at}: ${r.get("date")} is not a day of trip ${trip.id}`);
  if (!["travel", "hotel", "meals", "other"].includes(r.get("kind"))) fail(`${r.at}: unknown kind ${r.get("kind")}`);
  const amount = units(r, "amount", 2), rate = cur === "EUR" ? 10000 : rates.get(`${cur} ${r.get("date").slice(0, 7)}`);
  if (amount === 0) fail(`${r.at}: bad amount, it is zero`);
  if (rate === undefined) fail(`${r.at}: no rate for ${cur} in the month of ${r.get("date")}`);
  claims.push({ id, trip, kind: r.get("kind"), cents: Number((BigInt(amount) * BigInt(rate) + 5000n) / 10000n) });
}
if (!claims.length) fail("no claims");

const spent = (keep: (c: Claim) => boolean) => claims.filter(keep).reduce((a, c) => a + c.cents, 0);
const all = [...trips.values()], total = spent(() => true), out: string[] = [];
for (const t of all) {
  const s = spent((c) => c.trip === t);
  out.push(`trip ${t.id} ${t.last - t.first + 1} days ${claims.filter((c) => c.trip === t).length} claims spent ${euros(s)} left ${euros(t.allowance - s)}`);
}
for (const team of [...new Set(all.map((t) => t.team))].sort(cmp)) {
  const own = all.filter((t) => t.team === team), s = spent((c) => c.trip.team === team);
  out.push(`team ${team} ${own.length} trips spent ${euros(s)} left ${euros(own.reduce((a, t) => a + t.allowance, 0) - s)}`);
}
const kinds = [...new Set(claims.map((c) => c.kind))].map((k) => ({ k, s: spent((c) => c.kind === k) }));
for (const { k, s } of kinds.sort((a, b) => b.s - a.s || cmp(a.k, b.k))) {
  out.push(`kind ${k} ${euros(s)} ${(Math.floor((s * 1000) / total + 0.5) / 10).toFixed(1)}%`);
}
const over = all.filter((t) => spent((c) => c.trip === t) > t.allowance).map((t) => t.id);
out.push(`over ${over.length ? over.join(" ") : "none"}`);
const big = claims.toSorted((a, b) => b.cents - a.cents || cmp(a.id, b.id))[0];
out.push(`largest ${big.id} ${big.trip.person} ${euros(big.cents)}`);
out.push(`total ${euros(total)} of ${euros(all.reduce((a, t) => a + t.allowance, 0))}`);
console.log(out.join("\n"));
