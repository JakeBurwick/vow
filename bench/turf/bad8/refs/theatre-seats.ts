// Theatre seats: sold and free seats per row, takings, largest booking. Fails loudly on any record it cannot read.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const isObj = (v: unknown) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v: unknown) => typeof v === "string" && v !== "";
const isWhole = (v: unknown) => Number.isSafeInteger(v);
if (Deno.args.length < 1) fail("missing argument");
// deno-lint-ignore no-explicit-any
let data: any;
try {
  data = JSON.parse(Deno.args[0]);
} catch (e) {
  fail(`invalid JSON: ${(e as Error).message}`);
}
if (!isObj(data)) fail("expected a JSON object");
if (!Array.isArray(data.rows)) fail("missing rows list");
if (!isObj(data.fares)) fail("missing fares object");
if (!Array.isArray(data.bookings)) fail("missing bookings list");
const size = new Map<string, number>(), taken = new Map<string, Map<number, number>>();
// deno-lint-ignore no-explicit-any
data.rows.forEach((r: any, k: number) => {
  const w = `row ${k + 1}`;
  if (!isObj(r) || !isText(r.row)) fail(`${w}: missing row name`);
  if (size.has(r.row)) fail(`${w}: row ${r.row} is listed twice`);
  if (!isWhole(r.seats) || r.seats < 1) fail(`${w}: bad number of seats ${JSON.stringify(r.seats)}`);
  size.set(r.row, r.seats);
  taken.set(r.row, new Map());
});
const fares = new Map<string, number>(Object.entries(data.fares));
for (const [k, v] of fares) if (!isWhole(v) || v < 0) fail(`fare ${k}: bad price ${JSON.stringify(v)}`);
let takings = 0;
const sales: { name: string; n: number }[] = [];
// deno-lint-ignore no-explicit-any
data.bookings.forEach((b: any, k: number) => {
  const i = k + 1, w = `booking ${i}`;
  if (!isObj(b)) fail(`${w}: expected an object`);
  if (!isText(b.name)) fail(`${w}: missing name`);
  const { row, first, last, fare } = b;
  if (!size.has(row)) fail(`${w}: row ${JSON.stringify(row)} is not one of the rows`);
  if (!fares.has(fare)) fail(`${w}: fare ${JSON.stringify(fare)} is not one of the fares`);
  if (!isWhole(first)) fail(`${w}: missing or bad first seat ${JSON.stringify(first)}`);
  if (!isWhole(last)) fail(`${w}: missing or bad last seat ${JSON.stringify(last)}`);
  if (first > last) fail(`${w}: first seat ${first} is after last seat ${last}`);
  if (first < 1 || last > size.get(row)!) fail(`${w}: seats ${first} to ${last} are not all in row ${row}, which has seats 1 to ${size.get(row)}`);
  const t = taken.get(row)!;
  for (let s = first; s <= last; s++) {
    if (t.has(s)) fail(`${w}: seat ${s} in row ${row} is already sold in booking ${t.get(s)}`);
    t.set(s, i);
  }
  const n = last - first + 1;
  takings += n * fares.get(fare)!;
  sales.push({ name: b.name, n });
});
if (!sales.length) fail("no bookings, there is no largest booking");
const out: string[] = [];
for (const [r, n] of size) out.push(`${r} ${taken.get(r)!.size} ${n - taken.get(r)!.size}`);
out.push(`takings ${Math.floor(takings / 100)}.${String(takings % 100).padStart(2, "0")}`);
const top = sales.sort((a, b) => (b.n - a.n) || cmp(a.name, b.name))[0];
out.push(`largest ${top.name} ${top.n}`);
console.log(out.join("\n"));
