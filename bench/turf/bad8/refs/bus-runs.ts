// Bus runs: minutes, passengers and peak load per run, busiest stop, fullest run. Fails loudly on any line it cannot read.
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
type Run = { from: number; to: number | null; cap: number; on: number; now: number; peak: number; seen: Set<string> };
const runs = new Map<string, Run>(), stops = new Map<string, number>();
const WANT = new Map([["start", 4], ["stop", 6], ["end", 3]]);
let prev = 0;
lines.forEach((line, k) => {
  const n = k + 1, f = line.split(" ");
  if (f.length < 3) fail(`line ${n}: expected at least 3 fields, got ${f.length}`);
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(f[0])) fail(`line ${n}: bad time ${JSON.stringify(f[0])}`);
  const t = Number(f[0].slice(0, 2)) * 60 + Number(f[0].slice(3));
  if (t < prev) fail(`line ${n}: ${f[0]} is earlier than the line before it`);
  prev = t;
  const [, id, ev] = f;
  if (id === "") fail(`line ${n}: missing run id`);
  const want = WANT.get(ev);
  if (want === undefined) fail(`line ${n}: unknown event ${JSON.stringify(ev)}`);
  if (f.length !== want) fail(`line ${n}: expected ${want} fields for ${ev}, got ${f.length}`);
  if (ev === "start") {
    if (runs.has(id)) fail(`line ${n}: run ${id} has already started`);
    const cap = num(f[3], n, "capacity");
    if (cap === 0) fail(`line ${n}: bad capacity 0`);
    runs.set(id, { from: t, to: null, cap, on: 0, now: 0, peak: 0, seen: new Set() });
    return;
  }
  const r = runs.get(id);
  if (!r || r.to !== null) fail(`line ${n}: ${ev} for run ${id}, which is not under way`);
  if (ev === "end") {
    if (r.now !== 0) fail(`line ${n}: run ${id} ends with ${r.now} passengers still aboard`);
    r.to = t;
    return;
  }
  const stop = f[3];
  if (stop === "") fail(`line ${n}: missing stop name`);
  const on = num(f[4], n, "boarding count"), off = num(f[5], n, "alighting count");
  if (r.seen.has(stop)) fail(`line ${n}: run ${id} has already called at ${stop}`);
  r.seen.add(stop);
  if (off > r.now) fail(`line ${n}: ${off} get off run ${id}, which has only ${r.now} aboard`);
  r.now += on - off;
  if (r.now > r.cap) fail(`line ${n}: ${r.now} aboard run ${id}, which has room for ${r.cap}`);
  r.on += on;
  r.peak = Math.max(r.peak, r.now);
  stops.set(stop, (stops.get(stop) ?? 0) + on + off);
});
if (!runs.size) fail("no runs, there is no fullest run");
for (const [id, r] of runs) if (r.to === null) fail(`run ${id} never ends`);
if (!stops.size) fail("no stops, there is no busiest stop");
const out: string[] = [];
for (const id of [...runs.keys()].sort(cmp)) {
  const r = runs.get(id)!;
  out.push(`${id} ${r.to! - r.from} ${r.on} ${r.peak}`);
}
const first = (m: [string, number][]) => m.sort((a, b) => (b[1] - a[1]) || cmp(a[0], b[0]))[0];
out.push(`busiest ${first([...stops]).join(" ")}`);
out.push(`fullest ${first([...runs].map(([id, r]) => [id, Math.floor((r.peak * 100) / r.cap)])).join(" ")}`);
console.log(out.join("\n"));
