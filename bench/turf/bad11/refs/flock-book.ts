// Flock book: animals per breed, litters per ewe, daily gain, sales, heaviest animal, waiting times after medicine.
// Reads the diary into one list of events, checks each animal's own events, then reports. Stops on anything it cannot trust.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
function read(path: string): string[] {
  try {
    const s = new TextDecoder("utf-8", { fatal: true }).decode(Deno.readFileSync(path));
    if (s.includes("\ufffd")) fail(`${path}: damaged characters`);
    return s.replace(/\n$/, "").split("\n");
  } catch (e) {
    return fail(`cannot read ${path}: ${e}`);
  }
}
const iso = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);
function day(s: string): number {
  const ms = /^\d{4}-\d\d-\d\d$/.test(s) ? Date.parse(s + "T00:00:00Z") : NaN;
  if (Number.isNaN(ms) || iso(ms / 86400000) !== s) fail(`bad date ${s}`);
  return ms / 86400000;
}
const VALUE: Record<string, RegExp> = { weighed: /^\d+\.\d$/, treated: /^\d{1,4}$/, lambed: /^\d+$/, sold: /^\d+\.\d\d$/ };
type Event = { d: number; what: string; n: number };
type Animal = { tag: string; sex: string; born: number; mother: string; breed: string; status: string; events: Event[]; lambs: Animal[] };

if (Deno.args.length !== 2) fail("expected two files: flock, diary");
const [head, ...rows] = read(Deno.args[0]);
if (head !== "tag,sex,born,mother,breed,status") fail(`unexpected header ${head}`);
const flock = new Map<string, Animal>();
for (const row of rows) {
  const f = row.split(",");
  if (f.length !== 6 || f.some((x) => !x.trim() || x.startsWith("#"))) fail(`cannot read the flock line ${row}`);
  const [tag, sex, born, mother, breed, status] = f;
  if (!/^\d\d-\d{2,}$/.test(tag) || flock.has(tag)) fail(`bad or repeated tag in ${row}`);
  if (!/^(ewe|ram)$/.test(sex) || !/^(alive|sold|dead)$/.test(status)) fail(`unexpected sex or status in ${row}`);
  flock.set(tag, { tag, sex, born: day(born), mother, breed, status, events: [], lambs: [] });
}
const all = [...flock.values()];
for (const a of all) {
  if (a.mother === "-") continue;
  const m = flock.get(a.mother);
  if (!m || m.sex !== "ewe" || m.born >= a.born) fail(`${a.mother} cannot be the mother of ${a.tag}`);
  m.lambs.push(a);
}
let today = -Infinity;
const sales: { a: Animal; e: Event }[] = [];
for (const line of read(Deno.args[1])) {
  const [date, what, tag, value, ...more] = line.split(" "), d = day(date), a = flock.get(tag);
  if (more.length || (what === "died" ? value !== undefined : !VALUE[what]?.test(value ?? ""))) fail(`cannot read the diary line ${line}`);
  if (d < today) fail(`${line}: bad order, the line before it is later`);
  if (!a) fail(`${line}: unexpected tag, it is not in the flock file`);
  today = d;
  const e = { d, what, n: Number((value ?? "1").replace(".", "")) };
  if (e.n === 0) fail(`${line}: bad value 0`);
  a.events.push(e);
  if (what === "sold") sales.push({ a, e });
}
const of = (a: Animal, what: string) => a.events.filter((e) => e.what === what);
const litters = (a: Animal) => [...new Set(a.lambs.map((x) => x.born))].sort((x, y) => x - y);
const free = (a: Animal) => Math.max(-Infinity, ...of(a, "treated").map((e) => e.d + e.n));
for (const a of all) {
  const { tag, events } = a, end = events.findIndex((e) => e.what === "sold" || e.what === "died");
  if (events.length && events[0].d < a.born) fail(`${tag}: an unexpected event before it was born`);
  if (end >= 0 && end !== events.length - 1) fail(`${tag}: unexpected ${events[end + 1].what} after it was ${events[end].what}`);
  const now = end < 0 ? "alive" : events[end].what === "sold" ? "sold" : "dead";
  if (now !== a.status) fail(`${tag}: expected ${a.status}, the diary makes it ${now}`);
  if (now === "sold" && events[end].d < free(a)) fail(`${tag}: cannot be sold before ${iso(free(a))}`);
  const w = of(a, "weighed").map((e) => e.d);
  if (new Set(w).size !== w.length) fail(`${tag}: unexpected second weight on one day`);
  const born = litters(a), diary = of(a, "lambed");
  if (new Set(born.map((d) => iso(d).slice(0, 4))).size !== born.length) fail(`${tag}: cannot have two litters in a year`);
  const want = born.map((d) => `${d} ${a.lambs.filter((x) => x.born === d).length}`).join();
  if (want !== diary.map((e) => `${e.d} ${e.n}`).join()) fail(`${tag}: the lambs in the flock file and the diary cannot both be right`);
}

const out: string[] = [], kg = (n: number) => (n / 10).toFixed(1), euros = (n: number) => (n / 100).toFixed(2);
const n = (status: string, sex = "") => all.filter((a) => a.status === status && a.sex.includes(sex)).length;
out.push(`flock ${n("alive", "ewe")} ewes ${n("alive", "ram")} rams ${n("sold")} sold ${n("dead")} dead`);
for (const breed of [...new Set(all.map((a) => a.breed))].sort(cmp)) {
  const own = all.filter((a) => a.breed === breed);
  out.push(`breed ${breed} ${own.filter((a) => a.status === "alive").length} alive ${own.filter((a) => a.mother !== "-").length} born here`);
}
for (const a of all) if (a.lambs.length) out.push(`ewe ${a.tag} ${litters(a).length} litters ${a.lambs.length} lambs last ${iso(litters(a).at(-1)!)}`);
for (const a of all) {
  const w = of(a, "weighed"), x = w[0], y = w.at(-1)!;
  if (w.length > 1) out.push(`gain ${a.tag} ${kg(x.n)} to ${kg(y.n)} ${Math.floor((100 * (y.n - x.n)) / (y.d - x.d) + 0.5)} g/day`);
}
for (const { a, e } of sales) out.push(`sold ${a.tag} ${euros(e.n)} at ${e.d - a.born} days`);
const alive = all.filter((a) => a.status === "alive"), last = (a: Animal) => of(a, "weighed").at(-1)?.n ?? 0;
const top = alive.filter((a) => last(a) > 0).reduce<Animal | null>((m, a) => (m && last(m) >= last(a) ? m : a), null);
out.push(top ? `heaviest ${top.tag} ${kg(last(top))}` : "heaviest none");
const waits = alive.filter((a) => free(a) > today);
out.push(...(waits.length ? waits.map((a) => `wait ${a.tag} until ${iso(free(a))}`) : ["wait none"]));
out.push(`income ${euros(sales.reduce((s, x) => s + x.e.n, 0))}`);
console.log(out.join("\n"));
