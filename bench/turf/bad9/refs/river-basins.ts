// River basins: rivers and kilometres per basin, longest way to the sea. Fails loudly on any record it cannot read.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
type River = { name: string; km: number; into: string | null; at: number };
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
if (!Array.isArray(data?.rivers)) fail("missing rivers list");
const rivers = new Map<string, River>();
// deno-lint-ignore no-explicit-any
data.rivers.forEach((r: any, k: number) => {
  const w = `river ${k + 1}`;
  if (!isText(r?.name)) fail(`${w}: missing name`);
  if (rivers.has(r.name)) fail(`${w}: ${r.name} is listed twice`);
  if (!isWhole(r.km) || r.km < 1) fail(`${w}: missing or bad length ${JSON.stringify(r.km)}`);
  if (r.into === undefined || r.at === undefined) fail(`${w}: missing into or at`);
  if (r.into === null) {
    if (r.at !== null) fail(`${w}: ${r.name} joins at ${JSON.stringify(r.at)} but flows into no river`);
  } else {
    if (!isText(r.into)) fail(`${w}: bad into ${JSON.stringify(r.into)}`);
    if (!isWhole(r.at) || r.at < 0) fail(`${w}: missing or bad at ${JSON.stringify(r.at)}`);
  }
  rivers.set(r.name, { name: r.name, km: r.km, into: r.into, at: r.at ?? 0 });
});
if (!rivers.size) fail("no rivers, there is no longest way");
for (const r of rivers.values()) {
  if (r.into === null) continue;
  const p = rivers.get(r.into);
  if (!p) fail(`${r.name} flows into ${r.into}, which is not one of the rivers`);
  if (r.at > p.km) fail(`${r.name} joins ${p.name} at ${r.at} km, but that river is ${p.km} km long`);
}
// The sea river below r and the kilometres from r's source to the sea.
const down = (r: River, steps: number): [string, number] => {
  if (r.into === null) return [r.name, r.km];
  if (steps > rivers.size) fail(`${r.name} never reaches the sea, it flows in a loop`);
  const [sea, way] = down(rivers.get(r.into)!, steps + 1);
  return [sea, way - r.at + r.km];
};
const basins = new Map<string, [number, number]>();
for (const r of rivers.values()) if (r.into === null) basins.set(r.name, [0, 0]);
const ways: [string, number][] = [];
for (const r of rivers.values()) {
  const [sea, way] = down(r, 0);
  const b = basins.get(sea)!;
  b[0]++;
  b[1] += r.km;
  ways.push([r.name, way]);
}
for (const [name, [n, km]] of basins) console.log(`${name} ${n} ${km}`);
ways.sort((a, b) => (b[1] - a[1]) || cmp(a[0], b[0]));
console.log(`longest ${ways[0].join(" ")}`);
