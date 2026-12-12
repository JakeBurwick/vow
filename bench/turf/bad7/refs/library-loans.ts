// Library loans: loans returned and days late per member, books out, longest loan. Fails loudly on any line it cannot read.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const day = (s: string, n: number) => {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(s);
  if (!m) fail(`line ${n}: bad day ${JSON.stringify(s)}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d), back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) fail(`line ${n}: impossible day ${JSON.stringify(s)}`);
  return t / 86400000;
};
const lines = new TextDecoder().decode(await new Response(Deno.stdin.readable).arrayBuffer()).split("\n");
if (lines.length && lines[lines.length - 1] === "") lines.pop();
type Loan = { m: string; b: number; due: number };
type Done = { id: string; m: string; days: number; late: number };
const out = new Map<string, Loan>(), members = new Set<string>(), done: Done[] = [];
let prev: number | null = null;
lines.forEach((line, k) => {
  const n = k + 1, f = line.split(" ");
  if (f.length < 3) fail(`line ${n}: expected at least 3 fields, got ${f.length}`);
  const bid = f[1], ev = f[2];
  if (!["borrowed", "renewed", "returned"].includes(ev)) fail(`line ${n}: unknown event ${JSON.stringify(ev)}`);
  const want = ev === "borrowed" ? 4 : 3;
  if (f.length !== want) fail(`line ${n}: expected ${want} fields for ${ev}, got ${f.length}`);
  if (bid === "") fail(`line ${n}: missing book id`);
  const d = day(f[0], n);
  if (prev !== null && d < prev) fail(`line ${n}: day ${f[0]} is earlier than the line before it`);
  prev = d;
  if (ev === "borrowed") {
    if (f[3] === "") fail(`line ${n}: missing member`);
    if (out.has(bid)) fail(`line ${n}: ${bid} is borrowed while it is already out`);
    out.set(bid, { m: f[3], b: d, due: d + 21 });
    members.add(f[3]);
    return;
  }
  const loan = out.get(bid);
  if (!loan) fail(`line ${n}: ${bid} is ${ev} but it is not out on loan`);
  if (ev === "renewed") {
    if (d > loan.due) fail(`line ${n}: ${bid} is renewed when it is already overdue`);
    loan.due = d + 21;
  } else {
    done.push({ id: bid, m: loan.m, days: d - loan.b, late: Math.max(0, d - loan.due) });
    out.delete(bid);
  }
});
if (!done.length) fail("no loan is returned, there is no longest loan");
const res: string[] = [];
for (const m of [...members].sort(cmp)) {
  const mine = done.filter((x) => x.m === m);
  res.push(`${m} ${mine.length} ${mine.reduce((t, x) => t + x.late, 0)}`);
}
res.push(`out ${out.size}`);
const top = [...done].sort((a, b) => (b.days - a.days) || cmp(a.id, b.id))[0];
res.push(`longest ${top.id} ${top.days}`);
console.log(res.join("\n"));
