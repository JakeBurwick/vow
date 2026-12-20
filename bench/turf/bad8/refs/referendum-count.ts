// Referendum count: yes, no and turnout per district, overall result, highest turnout. Fails loudly on any row it cannot read.
function fail(msg: string): never {
  console.error(`error: ${msg}`);
  Deno.exit(1);
}
const cmp = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const pct = (b: number, r: number) => {
  const a = 2000 * b + r, t = (a - (a % (2 * r))) / (2 * r);
  return `${Math.floor(t / 10)}.${t % 10}`;
};
const HEADER = "station,district,registered,yes,no,blank,ballots";
const lines = new TextDecoder().decode(await new Response(Deno.stdin.readable).arrayBuffer()).split("\n");
if (lines.length && lines[lines.length - 1] === "") lines.pop();
if (!lines.length) fail("empty input, no header");
if (lines[0] !== HEADER) fail(`bad header ${JSON.stringify(lines[0])}`);
const names = HEADER.split(",");
type Row = { st: string; d: string; reg: number; yes: number; no: number; blank: number; bal: number };
const rows: Row[] = [], seen = new Map<string, number>();
lines.slice(1).forEach((line, k) => {
  const n = k + 2, f = line.split(",");
  if (f.length !== 7) fail(`line ${n}: expected 7 fields, got ${f.length}`);
  const [st, d] = f;
  if (d === "") fail(`line ${n}: missing district`);
  if (!st.startsWith(d + "-") || !/^[0-9]+$/.test(st.slice(d.length + 1))) fail(`line ${n}: station ${JSON.stringify(st)} does not belong to district ${JSON.stringify(d)}`);
  if (seen.has(st)) fail(`line ${n}: station ${st} is already on line ${seen.get(st)}`);
  seen.set(st, n);
  const [reg, yes, no, blank, bal] = f.slice(2).map((s, i) => {
    if (!/^[0-9]+$/.test(s)) fail(`line ${n}: bad ${names[i + 2]} count ${JSON.stringify(s)}`);
    return Number(s);
  });
  if (reg === 0) fail(`line ${n}: ${st} has no registered voters`);
  if (yes + no + blank !== bal) fail(`line ${n}: yes, no and blank add up to ${yes + no + blank}, not ${bal} ballots`);
  if (bal > reg) fail(`line ${n}: ${bal} ballots but only ${reg} registered voters`);
  rows.push({ st, d, reg, yes, no, blank, bal });
});
if (!rows.length) fail("no stations, there is no highest turnout");
const sum = (rs: Row[], get: (r: Row) => number) => rs.reduce((t, r) => t + get(r), 0);
const out: string[] = [];
for (const d of [...new Set(rows.map((r) => r.d))].sort(cmp)) {
  const rs = rows.filter((r) => r.d === d);
  out.push(`${d} ${sum(rs, (r) => r.yes)} ${sum(rs, (r) => r.no)} ${pct(sum(rs, (r) => r.bal), sum(rs, (r) => r.reg))}`);
}
out.push(`result ${sum(rows, (r) => r.yes)} ${sum(rows, (r) => r.no)} ${sum(rows, (r) => r.blank)}`);
const top = [...rows].sort((a, b) => (b.bal * a.reg - a.bal * b.reg) || cmp(a.st, b.st))[0];
out.push(`highest ${top.st} ${pct(top.bal, top.reg)}`);
console.log(out.join("\n"));
