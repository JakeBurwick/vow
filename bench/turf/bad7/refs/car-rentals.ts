// Car rentals: rentals, days and kilometres per car, totals, longest rental. Fails loudly on any row it cannot read.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const day = (s: string, n: number, what: string) => {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(s);
  if (!m) fail(`line ${n}: bad ${what} day ${JSON.stringify(s)}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d), back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) fail(`line ${n}: impossible ${what} day ${JSON.stringify(s)}`);
  return t / 86400000;
};
const km = (s: string, n: number, what: string) => {
  if (!/^[0-9]+$/.test(s)) fail(`line ${n}: bad ${what} reading ${JSON.stringify(s)}`);
  return Number(s);
};
const lines = new TextDecoder().decode(await new Response(Deno.stdin.readable).arrayBuffer()).split("\n");
if (lines.length && lines[lines.length - 1] === "") lines.pop();
if (!lines.length) fail("empty input, no header");
if (lines[0] !== "car,customer,picked_up,returned,km_out,km_in") fail(`bad header ${JSON.stringify(lines[0])}`);
type R = { car: string; cust: string; p: number; r: number; ko: number; ki: number; n: number };
const rentals: R[] = [];
lines.slice(1).forEach((line, k) => {
  const n = k + 2, f = line.split(",");
  if (f.length !== 6) fail(`line ${n}: expected 6 fields, got ${f.length}`);
  if (f[0] === "") fail(`line ${n}: missing car`);
  if (f[1] === "") fail(`line ${n}: missing customer`);
  const p = day(f[2], n, "pickup"), r = day(f[3], n, "return");
  const ko = km(f[4], n, "km_out"), ki = km(f[5], n, "km_in");
  if (r <= p) fail(`line ${n}: returned on ${f[3]}, not after it was picked up on ${f[2]}`);
  if (ki < ko) fail(`line ${n}: odometer reads ${ki} when returned, lower than ${ko} when picked up`);
  rentals.push({ car: f[0], cust: f[1], p, r, ko, ki, n });
});
if (!rentals.length) fail("no rentals, there is no longest rental");
const cars = new Map<string, R[]>();
for (const x of rentals) {
  if (!cars.has(x.car)) cars.set(x.car, []);
  cars.get(x.car)!.push(x);
}
for (const [c, rs] of cars) {
  rs.sort((a, b) => a.p - b.p);
  for (let i = 1; i < rs.length; i++) {
    const a = rs[i - 1], b = rs[i];
    if (b.p < a.r) fail(`line ${b.n}: ${c} is picked up before its rental on line ${a.n} returns it`);
    if (b.ko < a.ki) fail(`line ${b.n}: ${c}'s odometer reads ${b.ko}, lower than ${a.ki} at the end of its rental on line ${a.n}`);
  }
}
const out: string[] = [];
const days = (rs: R[]) => rs.reduce((t, x) => t + x.r - x.p, 0), kms = (rs: R[]) => rs.reduce((t, x) => t + x.ki - x.ko, 0);
for (const c of [...cars.keys()].sort(cmp)) out.push(`${c} ${cars.get(c)!.length} ${days(cars.get(c)!)} ${kms(cars.get(c)!)}`);
out.push(`total ${days(rentals)} ${kms(rentals)}`);
const top = [...rentals].sort((a, b) => ((b.r - b.p) - (a.r - a.p)) || cmp(a.cust, b.cust))[0];
out.push(`longest ${top.cust} ${top.r - top.p}`);
console.log(out.join("\n"));
