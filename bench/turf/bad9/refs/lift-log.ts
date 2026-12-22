// Lift log: trips, floors, moving seconds and spare kilograms per lift, busiest floor, longest trip. Fails loudly on any line it cannot read.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const num = (s: string, n: number, what: string) => {
  if (!/^[0-9]+$/.test(s)) fail(`line ${n}: bad ${what} ${JSON.stringify(s)}`);
  return Number(s);
};
const lines = new TextDecoder().decode(await new Response(Deno.stdin.readable).arrayBuffer()).split("\n");
if (lines.length && lines[lines.length - 1] === "") lines.pop();
type Trip = { from: number; to: number; load: number; left: number; secs: number };
type Lift = { limit: number; at: number; moving: Trip | null; trips: Trip[] };
const lifts = new Map<string, Lift>();
const WANT = new Map([["ready", 5], ["go", 6], ["arrive", 4]]);
let prev = 0;
lines.forEach((line, k) => {
  const n = k + 1, f = line.split(" ");
  if (f.length < 3) fail(`line ${n}: expected at least 3 fields, got ${f.length}`);
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$/.test(f[0])) fail(`line ${n}: bad time ${JSON.stringify(f[0])}`);
  const t = f[0].split(":").reduce((a, x) => a * 60 + Number(x), 0);
  if (t < prev) fail(`line ${n}: ${f[0]} is earlier than the line before it`);
  prev = t;
  const [, id, ev] = f;
  if (id === "") fail(`line ${n}: missing lift id`);
  const want = WANT.get(ev);
  if (want === undefined) fail(`line ${n}: unknown event ${JSON.stringify(ev)}`);
  if (f.length !== want) fail(`line ${n}: expected ${want} fields for ${ev}, got ${f.length}`);
  if (ev === "ready") {
    if (lifts.has(id)) fail(`line ${n}: lift ${id} is already ready`);
    lifts.set(id, { at: num(f[3], n, "floor"), limit: num(f[4], n, "limit"), moving: null, trips: [] });
    return;
  }
  const l = lifts.get(id);
  if (!l) fail(`line ${n}: ${ev} for lift ${id}, which was never ready`);
  if (ev === "go") {
    const from = num(f[3], n, "floor"), to = num(f[4], n, "floor"), load = num(f[5], n, "load");
    if (l.moving) fail(`line ${n}: lift ${id} leaves again before it has arrived at floor ${l.moving.to}`);
    if (from !== l.at) fail(`line ${n}: lift ${id} leaves floor ${from} but stands at floor ${l.at}`);
    if (from === to) fail(`line ${n}: lift ${id} leaves floor ${from} for the same floor`);
    if (load > l.limit) fail(`line ${n}: ${load} kg in lift ${id}, which takes at most ${l.limit}`);
    l.moving = { from, to, load, left: t, secs: 0 };
    return;
  }
  const floor = num(f[3], n, "floor");
  if (!l.moving) fail(`line ${n}: lift ${id} arrives but had not left`);
  if (floor !== l.moving.to) fail(`line ${n}: lift ${id} arrives at floor ${floor} but had left for floor ${l.moving.to}`);
  l.trips.push({ ...l.moving, secs: t - l.moving.left });
  l.at = floor;
  l.moving = null;
});
for (const [id, l] of lifts) if (l.moving) fail(`lift ${id} never arrives at floor ${l.moving.to}`);
const all = [...lifts].flatMap(([id, l]) => l.trips.map((x) => ({ id, ...x })));
if (!all.length) fail("no trips, there is no busiest floor");
const out: string[] = [];
for (const id of [...lifts.keys()].sort(cmp)) {
  const l = lifts.get(id)!, sum = (get: (x: Trip) => number) => l.trips.reduce((a, x) => a + get(x), 0);
  out.push(`${id} ${l.trips.length} ${sum((x) => Math.abs(x.to - x.from))} ${sum((x) => x.secs)} ${l.limit - Math.max(0, ...l.trips.map((x) => x.load))}`);
}
const arrivals = new Map<number, number>();
for (const x of all) arrivals.set(x.to, (arrivals.get(x.to) ?? 0) + 1);
out.push(`busiest ${[...arrivals].sort((a, b) => (b[1] - a[1]) || (a[0] - b[0]))[0].join(" ")}`);
const top = all.sort((a, b) => (b.secs - a.secs) || cmp(a.id, b.id))[0];
out.push(`longest ${top.id} ${top.secs}`);
console.log(out.join("\n"));
