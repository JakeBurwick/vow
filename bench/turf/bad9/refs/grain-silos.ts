// Grain silos: tonnes in, out and held per farm, total held, highest level. Fails loudly on any row it cannot read.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const hundredths = (s: string, n: number, what: string) => {
  if (!/^[0-9]+\.[0-9]{2}$/.test(s)) fail(`line ${n}: bad ${what} ${JSON.stringify(s)}`);
  return Number(s.replace(".", ""));
};
const show = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
const lines = new TextDecoder().decode(await new Response(Deno.stdin.readable).arrayBuffer()).split("\n");
if (lines.length && lines[lines.length - 1] === "") lines.pop();
if (!lines.length) fail("empty input, no header");
if (lines[0] !== "silo,farm,entry,kind,tonnes,level") fail(`bad header ${JSON.stringify(lines[0])}`);
const silos = new Map<string, { farm: string; entry: number; level: number }>();
const farms = new Map<string, { in: number; out: number }>();
let best: { silo: string; level: number } | null = null;
for (let i = 1; i < lines.length; i++) {
  const n = i + 1, f = lines[i].split(",");
  if (f.length !== 6) fail(`line ${n}: expected 6 fields, got ${f.length}`);
  const [silo, farm, entry, kind] = f;
  if (silo === "") fail(`line ${n}: missing silo`);
  if (farm === "") fail(`line ${n}: missing farm`);
  if (!/^[0-9]+$/.test(entry)) fail(`line ${n}: bad entry number ${JSON.stringify(entry)}`);
  if (kind !== "in" && kind !== "out") fail(`line ${n}: unknown kind ${JSON.stringify(kind)}`);
  const tonnes = hundredths(f[4], n, "tonnes"), level = hundredths(f[5], n, "level");
  if (tonnes === 0) fail(`line ${n}: bad tonnes 0.00`);
  const a = silos.get(silo) ?? { farm, entry: 0, level: 0 };
  if (a.farm !== farm) fail(`line ${n}: silo ${silo} is at farm ${a.farm}, not ${farm}`);
  if (Number(entry) !== a.entry + 1) fail(`line ${n}: expected entry ${a.entry + 1} of silo ${silo}, got ${entry}`);
  const now = a.level + (kind === "in" ? tonnes : -tonnes);
  if (now !== level) fail(`line ${n}: level ${f[5]} does not follow from ${show(a.level)} and ${kind} of ${f[4]}`);
  silos.set(silo, { farm, entry: a.entry + 1, level });
  const b = farms.get(farm) ?? { in: 0, out: 0 };
  if (kind === "in") b.in += tonnes;
  else b.out += tonnes;
  farms.set(farm, b);
  if (best === null || level > best.level || (level === best.level && cmp(silo, best.silo) < 0)) best = { silo, level };
}
if (best === null) fail("no entries, there is no highest level");
const out: string[] = [];
let total = 0;
for (const br of [...farms.keys()].sort(cmp)) {
  const b = farms.get(br)!;
  total += b.in - b.out;
  out.push(`${br} ${show(b.in)} ${show(b.out)} ${show(b.in - b.out)}`);
}
out.push(`total ${show(total)}`, `highest ${best.silo} ${show(best.level)}`);
console.log(out.join("\n"));
