// Bakery batches: good pieces, cost and margin per recipe, pieces per day, use of ingredients and what to buy.
// Checks the three files, joins them, then works the report out from the joined batches.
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
function rows(path: string, header: string): { at: string; f: string[] }[] {
  const [head, ...rest] = read(path).replace(/\n$/, "").split("\n"), width = header.split(",").length;
  if (head !== header) fail(`${path}: expected the header ${header}`);
  return rest.map((line, i) => {
    const f = line.split(","), at = `${path} line ${i + 2}`;
    if (f.length !== width) fail(`${at}: expected ${width} fields, got ${f.length}`);
    if (f.includes("")) fail(`${at}: empty field`);
    return { at, f };
  });
}
const count = (s: string, at: string, low = 0): number => {
  const v = /^[0-9]+$/.test(s) ? Number(s) : NaN;
  return Number.isSafeInteger(v) && v >= low ? v : fail(`${at}: bad number ${s}`);
};
const text = (v: unknown, at: string): string => typeof v === "string" && v !== "" ? v : fail(`${at}: bad or missing text`);
const size = (v: unknown, at: string): number => Number.isSafeInteger(v) && (v as number) > 0 ? v as number : fail(`${at}: bad or missing number`);
const list = (v: unknown, at: string): Record<string, unknown>[] => {
  if (!Array.isArray(v) || v.some((x) => typeof x !== "object" || x === null || Array.isArray(x))) fail(`${at}: expected a list of objects`);
  return v;
};
const euros = (c: number) => (c < 0 ? "-" : "") + (Math.abs(c) / 100).toFixed(2);
const add = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

if (Deno.args.length !== 3) fail("expected three files: recipes, ingredients, batches");
type Item = { item: string; unit: string; pack: number; price: number; stock: number; min: number };
const shelf = new Map<string, Item>();
for (const { at, f: [item, unit, pack, price, stock, min] } of rows(Deno.args[1], "item,unit,pack,price,stock,minimum")) {
  if (shelf.has(item)) fail(`${at}: ${item} is listed twice`);
  if (!["g", "ml", "pc"].includes(unit)) fail(`${at}: unknown unit ${unit}`);
  if (!/^[0-9]+\.[0-9]{2}$/.test(price)) fail(`${at}: bad price ${price}`);
  shelf.set(item, { item, unit, pack: count(pack, at, 1), price: count(price.replace(".", ""), at, 1), stock: count(stock, at), min: count(min, at) });
}
let doc: { recipes?: unknown } | null = null;
try {
  doc = JSON.parse(read(Deno.args[0]));
} catch (e) {
  fail(`${Deno.args[0]}: ${e}`);
}
type Recipe = { name: string; pieces: number; cents: number; uses: { of: Item; amount: number }[] };
const recipes = new Map<string, Recipe>();
for (const [i, r] of list(doc?.recipes, "recipes").entries()) {
  const at = `recipe ${i + 1}`, name = text(r.name, `${at} name`);
  if (recipes.has(name)) fail(`${at}: ${name} is listed twice`);
  const uses = list(r.items, `${at} items`).map((x) => {
    const item = text(x.item, `${at} item`), of = shelf.get(item);
    if (!of) fail(`${at}: ${item} is not in the ingredients file`);
    if (x.unit !== of.unit) fail(`${at}: ${item} is measured in ${x.unit}, but in ${of.unit} in the ingredients file`);
    return { of, amount: size(x.amount, `${at} ${item} amount`) };
  });
  if (new Set(uses.map((u) => u.of)).size !== uses.length) fail(`${at}: an item is listed twice`);
  recipes.set(name, { name, pieces: size(r.pieces, `${at} pieces`), cents: size(r.cents, `${at} cents`), uses });
}
type Batch = { on: string; recipe: Recipe; runs: number; burnt: number; good: number };
const batches = new Map<string, Batch>();
for (const { at, f } of rows(Deno.args[2], "batch,date,recipe,runs,baked,burnt,good")) {
  const [id, on, name] = f, recipe = recipes.get(name);
  if (batches.has(id)) fail(`${at}: batch ${id} is listed twice`);
  const ms = /^\d{4}-\d\d-\d\d$/.test(on) ? Date.parse(on + "T00:00:00Z") : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== on) fail(`${at}: bad date ${on}`);
  if (!recipe) fail(`${at}: recipe ${name} is not in the recipes file`);
  const runs = count(f[3], at, 1), [baked, burnt, good] = f.slice(4).map((s) => count(s, at));
  if (baked !== runs * recipe.pieces) fail(`${at}: ${runs} runs of ${name} make ${runs * recipe.pieces} pieces, not ${baked}`);
  if (burnt + good !== baked) fail(`${at}: burnt and good do not add up to baked`);
  batches.set(id, { on, recipe, runs, burnt, good });
}
if (!batches.size) fail("no batches");

const all = [...batches.values()], out: string[] = [];
const usedBy = (b: Batch, it: Item) => b.runs * (b.recipe.uses.find((u) => u.of === it)?.amount ?? 0);
const done = [...recipes.values()].map((r) => {
  const own = all.filter((b) => b.recipe === r), good = add(own.map((b) => b.good)), runs = add(own.map((b) => b.runs));
  const cost = Math.floor(add(r.uses.map((u) => (runs * u.amount * u.of.price) / u.of.pack)) + 0.5);
  return { name: r.name, n: own.length, good, cost, margin: good * r.cents - cost };
});
for (const r of done) out.push(`${r.name}: ${r.n} batches, ${r.good} good, cost ${euros(r.cost)}, margin ${euros(r.margin)}`);
for (const on of [...new Set(all.map((b) => b.on))].sort()) {
  const own = all.filter((b) => b.on === on);
  out.push(`${on}: ${own.length} batches, ${add(own.map((b) => b.good))} good, ${add(own.map((b) => b.burnt))} burnt`);
}
const buy: string[] = [];
let bill = 0;
for (const it of shelf.values()) {
  const used = add(all.map((b) => usedBy(b, it))), left = it.stock - used;
  if (left < 0) fail(`${used} ${it.unit} of ${it.item} used, but the stock was ${it.stock}`);
  out.push(`${it.item}: used ${used} ${it.unit}, left ${left} ${it.unit}`);
  const packs = Math.ceil(Math.max(0, it.min - left) / it.pack);
  if (packs) buy.push(`buy ${it.item}: ${packs} packs, ${euros(packs * it.price)}`);
  bill += packs * it.price;
}
out.push(...(buy.length ? buy : ["buy nothing"]));
out.push(`best ${done.toSorted((a, b) => b.margin - a.margin || cmp(a.name, b.name))[0].name}`);
out.push(`total cost ${euros(add(done.map((r) => r.cost)))}, margin ${euros(add(done.map((r) => r.margin)))}, to buy ${euros(bill)}`);
console.log(out.join("\n"));
