// Harbour dues: use of each berth, dues and cargo per ship and owner, longest stay, most ships moored at once.
// Works the log out into a list of finished stays, then adds the stays up. Stops on anything it cannot trust.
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
    return new TextDecoder("utf-8", { fatal: true }).decode(Deno.readFileSync(path));
  } catch (e) {
    return fail(`cannot read ${path}: ${e}`);
  }
}
type Obj = Record<string, unknown>;
const objects = (v: unknown, what: string): Obj[] =>
  Array.isArray(v) && v.every((x) => x !== null && typeof x === "object" && !Array.isArray(x)) ? v : fail(`missing or bad list of ${what}`);
const text = (o: Obj, k: string): string => typeof o[k] === "string" && o[k] !== "" ? o[k] as string : fail(`bad or missing ${k} in ${JSON.stringify(o)}`);
const count = (o: Obj, k: string, low: number): number =>
  Number.isSafeInteger(o[k]) && (o[k] as number) >= low ? o[k] as number : fail(`bad or missing ${k} in ${JSON.stringify(o)}`);
function minute(stamp: string, at: string): number {
  const iso = stamp.replace(" ", "T"), ms = Date.parse(iso + ":00Z");
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 16) !== iso) fail(`${at}: bad time ${stamp}`);
  return ms / 60000;
}

if (Deno.args.length !== 2) fail("expected two files: harbour, log");
let doc: Obj | null = null;
try {
  doc = JSON.parse(read(Deno.args[0]));
} catch (e) {
  fail(`${Deno.args[0]}: ${e}`);
}
const berths = new Map<string, { metres: number; hourly: number; ship: string | null }>();
for (const b of objects(doc?.berths, "berths")) {
  const id = text(b, "berth");
  if (berths.has(id)) fail(`berth ${id} is listed twice`);
  berths.set(id, { metres: count(b, "metres", 1), hourly: count(b, "hourly", 1), ship: null });
}
type Stay = { ship: string; berth: string; start: number; mins: number; tonnes: number; dues: number };
type Ship = { owner: string; metres: number; hold: number; aboard: number; now: Stay | null };
const ships = new Map<string, Ship>();
for (const s of objects(doc?.ships, "ships")) {
  const id = text(s, "ship"), hold = count(s, "hold", 1), aboard = count(s, "aboard", 0);
  if (ships.has(id)) fail(`ship ${id} is listed twice`);
  if (aboard > hold) fail(`ship ${id} cannot hold ${aboard} tonnes`);
  ships.set(id, { owner: text(s, "owner"), metres: count(s, "metres", 1), hold, aboard, now: null });
}
const stays: Stay[] = [];
const times: number[] = [];
let peak = 0;
for (const [i, line] of read(Deno.args[1]).replace(/\n$/, "").split("\n").entries()) {
  const at = `line ${i + 1}`, f = line.split(" ");
  if (f.length !== 5) fail(`${at}: expected 5 fields, got ${f.length}`);
  const [day, clock, id, event, what] = f, t = minute(`${day} ${clock}`, at), ship = ships.get(id);
  if (times.length && t < times[times.length - 1]) fail(`${at}: earlier than the line before it`);
  times.push(t);
  if (!ship) fail(`${at}: ship ${id} is not in the harbour file`);
  if (event === "moors") {
    const berth = berths.get(what);
    if (!berth) fail(`${at}: berth ${what} is not in the harbour file`);
    if (ship.now) fail(`${at}: ${id} has not left ${ship.now.berth}`);
    if (berth.ship) fail(`${at}: ${berth.ship} is still at ${what}, ${id} cannot moor there`);
    if (ship.metres > berth.metres) fail(`${at}: ${id} (${ship.metres} m) cannot fit at ${what} (${berth.metres} m)`);
    berth.ship = id;
    ship.now = { ship: id, berth: what, start: t, mins: 0, tonnes: 0, dues: 0 };
    stays.push(ship.now);
    peak = Math.max(peak, [...berths.values()].filter((b) => b.ship).length);
    continue;
  }
  const stay = ship.now;
  if (!stay) fail(`${at}: ${id} is not moored`);
  if (event === "loads" || event === "unloads") {
    const n = /^[0-9]+$/.test(what) ? Number(what) : 0;
    if (n === 0) fail(`${at}: bad tonnes ${what}`);
    ship.aboard += event === "loads" ? n : -n;
    if (ship.aboard < 0 || ship.aboard > ship.hold) fail(`${at}: ${id} cannot have ${ship.aboard} tonnes aboard`);
    stay.tonnes += n;
  } else if (event === "leaves") {
    if (what !== stay.berth) fail(`${at}: ${id} leaves ${what} but was moored at ${stay.berth}`);
    const berth = berths.get(what)!;
    stay.mins = t - stay.start;
    if (stay.mins === 0) fail(`${at}: bad stay, no minutes`);
    const hours = Math.ceil(stay.mins / 60) * berth.hourly;
    stay.dues = (stay.mins > 1440 ? Math.floor((hours * 9) / 10) : hours) + stay.tonnes * 2;
    berth.ship = null;
    ship.now = null;
  } else fail(`${at}: unknown event ${event}`);
}
for (const [id, s] of ships) if (s.now) fail(`${id} never leaves ${s.now.berth}`);
if (!stays.length) fail("no stays in the log");

const span = times[times.length - 1] - times[0], out: string[] = [];
const sum = (xs: Stay[], k: "mins" | "tonnes" | "dues") => xs.reduce((a, s) => a + s[k], 0);
for (const id of berths.keys()) {
  const own = stays.filter((s) => s.berth === id), mins = sum(own, "mins");
  out.push(`berth ${id} ${own.length} stays ${mins} minutes ${(Math.floor((mins * 1000) / span + 0.5) / 10).toFixed(1)}%`);
}
for (const [id, s] of ships) {
  const own = stays.filter((x) => x.ship === id);
  out.push(`ship ${id} ${own.length} stays dues ${sum(own, "dues")} aboard ${s.aboard}`);
}
for (const owner of [...new Set([...ships.values()].map((s) => s.owner))].sort(cmp)) {
  const own = stays.filter((x) => ships.get(x.ship)!.owner === owner);
  out.push(`owner ${owner} ${own.length} stays ${sum(own, "tonnes")} tonnes dues ${sum(own, "dues")}`);
}
const top = stays.reduce((a, s) => (s.mins > a.mins ? s : a));
out.push(`longest ${top.ship} ${top.berth} ${top.mins}`, `peak ${peak}`, `total ${sum(stays, "dues")}`);
console.log(out.join("\n"));
