// Van hire: hires and billed days per van, late returns, longest hire. Fails loudly on any record it cannot read.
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
// deno-lint-ignore no-explicit-any
const stamp = (h: any, key: string, where: string) => {
  const t = h[key];
  if (typeof t !== "string") fail(`${where}: missing or bad ${key} time ${JSON.stringify(t)}`);
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})$/.exec(t);
  if (!m) fail(`${where}: bad ${key} time ${JSON.stringify(t)}`);
  const [y, mo, d, hh, mm] = m.slice(1).map(Number);
  const ms = Date.UTC(y, mo - 1, d, hh, mm), back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || hh > 23 || mm > 59) fail(`${where}: impossible ${key} time ${JSON.stringify(t)}`);
  return ms / 60000;
};
if (Deno.args.length < 1) fail("missing argument");
// deno-lint-ignore no-explicit-any
let data: any;
try {
  data = JSON.parse(Deno.args[0]);
} catch (e) {
  fail(`invalid JSON: ${(e as Error).message}`);
}
if (!isObj(data)) fail("expected a JSON object");
const vans = data.vans, hires = data.hires;
if (!Array.isArray(vans) || !vans.every((v: unknown) => typeof v === "string" && v !== "")) fail("missing or bad vans list");
if (new Set(vans).size !== vans.length) fail("a van is listed twice");
if (!Array.isArray(hires)) fail("missing hires list");
type H = { c: string; o: number; d: number; b: number; i: number };
const per = new Map<string, H[]>(vans.map((v: string) => [v, [] as H[]]));
const rows: H[] = [];
// deno-lint-ignore no-explicit-any
hires.forEach((h: any, k: number) => {
  const i = k + 1, w = `hire ${i}`;
  if (!isObj(h)) fail(`${w}: expected an object`);
  if (typeof h.customer !== "string" || h.customer === "") fail(`${w}: missing customer`);
  if (typeof h.van !== "string" || !per.has(h.van)) fail(`${w}: van ${JSON.stringify(h.van)} is not one of the vans`);
  const o = stamp(h, "out", w), d = stamp(h, "due", w), b = stamp(h, "back", w);
  if (b <= o) fail(`${w}: comes back at ${h.back}, not after it goes out at ${h.out}`);
  if (d <= o) fail(`${w}: due back at ${h.due}, not after it goes out at ${h.out}`);
  const r = { c: h.customer, o, d, b, i };
  per.get(h.van)!.push(r);
  rows.push(r);
});
if (!rows.length) fail("no hires, there is no longest hire");
for (const [v, rs] of per) {
  rs.sort((x, y) => x.o - y.o);
  for (let k = 1; k < rs.length; k++) {
    if (rs[k].o < rs[k - 1].b) fail(`hire ${rs[k].i}: ${v} goes out before hire ${rs[k - 1].i} brings it back`);
  }
}
const out: string[] = [];
for (const v of vans as string[]) {
  const rs = per.get(v)!;
  out.push(`${v} ${rs.length} ${rs.reduce((t, r) => t + Math.ceil((r.b - r.o) / 1440), 0)}`);
}
out.push(`late ${rows.filter((r) => r.b > r.d).length}`);
const top = [...rows].sort((x, y) => ((y.b - y.o) - (x.b - x.o)) || cmp(x.c, y.c))[0];
const m = top.b - top.o;
out.push(`longest ${top.c} ${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`);
console.log(out.join("\n"));
