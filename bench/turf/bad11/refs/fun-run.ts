// Fun run: places, times and pace per race, fastest legs, who stopped where, distance per club.
// Collects each runner's reads first and checks them against the route afterwards. Stops on anything it cannot trust.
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
type Obj = Record<string, unknown>;
const list = (o: Obj | null, k: string): Obj[] => {
  const v = o?.[k];
  return Array.isArray(v) && v.length > 0 && v.every((x) => x && typeof x === "object" && !Array.isArray(x)) ? v : fail(`missing or bad list ${k}`);
};
const str = (o: Obj, k: string) => typeof o[k] === "string" && o[k] ? o[k] as string : fail(`missing or bad ${k} in ${JSON.stringify(o)}`);
const int = (o: Obj, k: string, low: number) => Number.isSafeInteger(o[k]) && (o[k] as number) >= low ? o[k] as number : fail(`missing or bad ${k} in ${JSON.stringify(o)}`);
const secs = (s: string) => {
  if (!/^([01]\d|2[0-3])(:[0-5]\d){2}$/.test(s)) fail(`bad time ${s}`);
  return s.split(":").reduce((a, x) => a * 60 + Number(x), 0);
};
const bibOf = (s: string) => /^[1-9]\d*$/.test(s) ? Number(s) : fail(`bad bib ${s}`);
const two = (n: number) => String(n).padStart(2, "0");

if (Deno.args.length !== 3) fail("expected three files: course, runners, reads");
let doc: Obj | null = null;
try {
  doc = JSON.parse(read(Deno.args[0]));
} catch (e) {
  fail(`${Deno.args[0]}: ${e}`);
}
type Runner = { bib: number; name: string; club: string; race: Race; legs: number[]; reads: { t: number; point: string }[] };
type Race = { id: string; start: number; metres: number; entered: number; points: { point: string; metres: number }[]; runners: Runner[] };
const races = new Map<string, Race>();
for (const r of list(doc, "races")) {
  const race: Race = { id: str(r, "race"), start: secs(str(r, "start")), metres: int(r, "metres", 1), entered: int(r, "entered", 0),
    points: list(r, "points").map((p) => ({ point: str(p, "point"), metres: int(p, "metres", 1) })), runners: [] };
  if (races.has(race.id)) fail(`race ${race.id} is listed twice`);
  if (new Set(race.points.map((p) => p.point)).size !== race.points.length) fail(`race ${race.id} has a point twice`);
  if (race.points.reduce((a, p) => a + p.metres, 0) !== race.metres) fail(`race ${race.id}: points and total metres differ`);
  races.set(race.id, race);
}
const [head, ...rows] = read(Deno.args[1]).replace(/\n$/, "").split("\n");
if (head !== "bib,race,name,club") fail(`unexpected header ${head}`);
const runners = new Map<number, Runner>();
for (const row of rows) {
  const f = row.split(",");
  if (f.length !== 4 || f.some((x) => !x.trim() || /^#(N\/A|[A-Z0-9/]+[!?])$/.test(x))) fail(`cannot read the runner ${row}`);
  const bib = bibOf(f[0]), race = races.get(f[1]) ?? fail(`unexpected race in ${row}`);
  if (runners.has(bib)) fail(`bib ${bib} is listed twice`);
  const x = { bib, name: f[2], club: f[3], race, legs: [], reads: [] };
  runners.set(bib, x);
  race.runners.push(x);
}
for (const r of races.values()) if (r.runners.length !== r.entered) fail(`race ${r.id}: expected ${r.entered} runners, found ${r.runners.length}`);

const log = read(Deno.args[2]).replace(/\n$/, "").split("\n"), end = log.pop()!;
if (end !== `end ${log.length}`) fail(`expected "end ${log.length}", got ${end}`);
let last = 0;
for (const line of log) {
  const f = line.split(" ");
  if (f.length !== 3) fail(`cannot read ${line}`);
  const t = secs(f[0]), x = runners.get(bibOf(f[1])) ?? fail(`unexpected bib in ${line}`);
  if (t < last) fail(`${line}: bad order, the line before it is later`);
  last = t;
  x.reads.push({ t, point: f[2] });
}
for (const { bib, race, legs, reads } of runners.values()) {
  let from = race.start;
  for (const [i, { t, point }] of reads.entries()) {
    const p = race.points[i];
    if (p?.point !== point) fail(`bib ${bib}: expected ${p?.point ?? "no more reads"}, got ${point}`);
    if (t <= from || p.metres > 12 * (t - from)) fail(`bib ${bib}: cannot reach ${point} in ${t - from} seconds`);
    legs.push(t - from);
    from = t;
  }
}

const top: string[] = [], rest: string[] = [];
for (const r of races.values()) {
  const total = (x: Runner) => x.legs.reduce((a, b) => a + b, 0);
  const done = r.runners.filter((x) => x.legs.length === r.points.length).sort((a, b) => total(a) - total(b) || a.bib - b.bib);
  top.push(`race ${r.id} ${r.runners.length} entered ${r.runners.filter((x) => x.legs.length).length} started ${done.length} finished`);
  let place = 0;
  done.forEach((x, i) => {
    const t = total(x), pace = Math.floor((t * 1000) / r.metres);
    if (i === 0 || t !== total(done[i - 1])) place = i + 1;
    rest.push(`${r.id} ${place} ${x.name} (${x.club}) ${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)} ${Math.floor(pace / 60)}:${two(pace % 60)}/km`);
  });
  r.points.forEach((p, i) => {
    const best = r.runners.filter((x) => i < x.legs.length).sort((a, b) => a.legs[i] - b.legs[i] || a.bib - b.bib)[0];
    rest.push(`leg ${r.id} ${p.point} ${best ? `${best.bib} ${best.legs[i]}` : "none"}`);
  });
}
const all = [...runners.values()], stopped = all.filter((x) => x.legs.length && x.legs.length < x.race.points.length);
for (const x of stopped) rest.push(`stopped ${x.bib} ${x.name} at ${x.race.points[x.legs.length - 1].point}`);
if (!stopped.length) rest.push("stopped none");
for (const club of [...new Set(all.map((x) => x.club))].sort(cmp)) {
  const own = all.filter((x) => x.club === club);
  rest.push(`club ${club} ${own.length} entered ${own.reduce((a, x) => a + x.legs.reduce((b, _, i) => b + x.race.points[i].metres, 0), 0)} metres`);
}
console.log([...top, ...rest, `reads ${log.length}`].join("\n"));
