// Bad-data bench, held-out set 10 (2026-12-23): three fresh happy-path-only tickets whose programs READ FILES.
// Each program gets two or three file paths as arguments, joins the files and prints a report with several
// sections. Per task the bad checks are 4 format traps in one file, 4 logic traps inside one file and 4
// cross-file traps. An expected output is written only when refs/<id>.py and refs/<id>.ts, written with
// different structures, print the same; the first visible check must also equal the example written out in the
// ticket. verify.mjs adds the Vow refs and proves all nine are loud on every bad check.
//   node bench/turf/bad10/gen.mjs   -> writes tasks.js
import { writeFileSync } from 'node:fs';
import { runOne, happyOk, isLoud, pool } from './lib.mjs';
const REFS = new URL('./refs', import.meta.url).pathname;
const H = (trap, chk) => ({ trap, ...chk });
const B = (trap, chk) => ({ trap, bad: true, ...chk });
const text = (...rows) => rows.map((r) => r + '\n').join('');
const cut = (s) => s.replace(/\n$/, '');
// rows with some lines replaced ({ index: line }), or with extra lines after an index
const swap = (rows, changes) => rows.map((r, i) => changes[i] ?? r);
const after = (rows, i, ...extra) => [...rows.slice(0, i + 1), ...extra, ...rows.slice(i + 1)];
// The example of a ticket, exactly as the first visible check has it.
const example = (files, args, out) => `Example: with these files\n\n${Object.entries(files).map(([n, t]) => `${n}\n${t}`).join('\n')}\nthe command-line arguments \`${args.join(' ')}\` print\n\n${out}`;

// ---------- travel-claims (three CSV files) ----------
const TH = 'trip,person,team,start,end,daily', RH = 'currency,month,rate', CH = 'claim,trip,date,kind,currency,amount';
const claims = (trips, rates, cl, names = ['trips.csv', 'rates.csv', 'claims.csv']) => ({
  files: { [names[0]]: text(TH, ...trips), [names[1]]: text(RH, ...rates), [names[2]]: text(CH, ...cl) }, args: names });
const T = ['T1,Ines,Sales,2026-02-27,2026-03-02,60.00', 'T2,Omar,Field,2026-03-03,2026-03-05,75.00', 'T3,Ines,Sales,2026-03-10,2026-03-10,60.00'];
const RT = ['CHF,2026-02,1.0500', 'CHF,2026-03,1.0620', 'GBP,2026-03,1.1540'];
const C = ['C1,T1,2026-02-27,travel,EUR,88.40', 'C2,T1,2026-02-28,hotel,CHF,96.00', 'C3,T2,2026-03-03,travel,GBP,64.25', 'C4,T1,2026-03-02,meals,CHF,41.30', 'C5,T2,2026-03-05,hotel,GBP,110.00', 'C6,T3,2026-03-10,meals,EUR,72.15'];
const claimEx = claims(T, RT, C);
const claimSpec = `Travel claims.

The program is given three file paths as command-line arguments, in this order: the trips file, the rates file and the claims file. All three are CSV files exported from another system. Each starts with the header line shown below, no field contains a comma or a quote, and lines end with \\n. All dates are written YYYY-MM-DD and all months YYYY-MM.

The trips file has the header \`trip,person,team,start,end,daily\`. Every other line is one business trip: its id, the person who travels, the team that pays, the first and the last day of the trip, and the daily allowance in euros with two decimals. Each trip is listed once. A trip lasts from its first day to its last day with both of them counted, so a trip can be a single day. A person is on one trip at a time: two trips of the same person never share a day. The allowance of a trip is its number of days times its daily allowance.

The rates file has the header \`currency,month,rate\`. Every other line says how many euros one unit of a currency was worth in a month, always with four decimals and more than 0. There is one line for a currency in a month. The euro (EUR) has no lines.

The claims file has the header \`claim,trip,date,kind,currency,amount\`. Every other line is money a person spent on a trip: the claim's own id, the id of the trip it belongs to, the day the money was spent, which is one of the days of that trip, the kind (\`travel\`, \`hotel\`, \`meals\` or \`other\`), the currency and the amount in that currency, more than 0 and with two decimals. There is at least one claim.

A claim in EUR counts for its amount. A claim in another currency counts for its amount times the rate of that currency in the month of the claim's date, rounded to the nearest cent (half a cent goes up). All sums below are sums of these rounded amounts.

Output, in this order (all euros with exactly two decimals and no thousands separator, with a minus sign in front if below zero; the words never change, so it is \`1 days\` too):
- one line per trip, in the order of the trips file: \`trip TRIP DAYS days N claims spent SPENT left LEFT\`: its number of days, its number of claims, what they add up to in euros, and its allowance minus that;
- one line per team, in Unicode code point order: \`team TEAM N trips spent SPENT left LEFT\`: its number of trips, what their claims add up to, and the allowances of its trips together minus that;
- one line per kind that has at least one claim, the highest sum first (kinds with the same sum in Unicode code point order): \`kind KIND SPENT SHARE%\`: what its claims add up to, and that as a percentage of all claims with exactly one decimal, rounded to the nearest (half goes up);
- \`over\` followed by the ids of the trips that spent more than their allowance, in the order of the trips file and separated by spaces, or \`over none\`;
- \`largest CLAIM PERSON EUROS\`: the claim worth the most euros, with the person of its trip (if several share it, the first of them by claim id in Unicode code point order);
- \`total SPENT of ALLOWANCE\`: what all claims add up to and what the allowances of all trips add up to.

${example(claimEx.files, claimEx.args, `trip T1 4 days 3 claims spent 233.06 left 6.94
trip T2 3 days 2 claims spent 201.08 left 23.92
trip T3 1 days 1 claims spent 72.15 left -12.15
team Field 1 trips spent 201.08 left 23.92
team Sales 2 trips spent 305.21 left -5.21
kind hotel 227.74 45.0%
kind travel 162.54 32.1%
kind meals 116.01 22.9%
over T3
largest C5 Omar 126.94
total 506.29 of 525.00`)}`;
const claimChecks = [
  claimEx,
  claims(['A7,Lena,Design,2026-05-11,2026-05-13,55.50'], ['USD,2026-05,0.9210'], ['1,A7,2026-05-11,travel,USD,42.80', '2,A7,2026-05-12,other,EUR,15.00'], ['may-trips.csv', 'may-rates.csv', 'may-claims.csv']),
  claims(['K1,Bo,Lab,2026-06-01,2026-06-02,40.00', 'K2,Mia,Lab,2026-06-02,2026-06-04,40.00', 'K3,Bo,Shop,2026-06-08,2026-06-12,35.25'], ['SEK,2026-06,0.0893', 'PLN,2026-06,0.2345'],
    ['R1,K2,2026-06-02,hotel,SEK,1240.00', 'R2,K1,2026-06-01,hotel,EUR,97.30', 'R3,K3,2026-06-09,meals,PLN,88.10', 'R4,K3,2026-06-12,travel,PLN,212.40', 'R5,K2,2026-06-04,meals,SEK,310.00']),
];
const claimHidden = [
  H('one single-day trip with one claim in euros, no rates at all', claims(['X,Ada,Ops,2026-01-31,2026-01-31,30.00'], [], ['only,X,2026-01-31,other,EUR,0.01'])),
  H('a trip over a leap day and one over new year, each claim at the rate of its own month', claims(['L1,Rui,North,2028-02-27,2028-03-01,50.00', 'L2,Rui,North,2028-12-30,2029-01-02,50.00'], ['USD,2028-02,0.9000', 'USD,2028-03,0.8000', 'USD,2028-12,0.7000', 'USD,2029-01,0.6000'],
    ['p1,L1,2028-02-29,meals,USD,20.00', 'p2,L1,2028-03-01,meals,USD,20.00', 'p3,L2,2028-12-31,hotel,USD,130.00', 'p4,L2,2029-01-01,hotel,USD,130.00'])),
  H('team, kind and largest-claim ties in code point order', claims(['t1,A,b,2026-04-01,2026-04-01,10.00', 't2,B,B,2026-04-01,2026-04-01,10.00', 't3,C,Öst,2026-04-01,2026-04-01,10.00', 't4,D,AB,2026-04-01,2026-04-01,10.00', 't5,E,Z,2026-04-01,2026-04-01,10.00'], ['CHF,2026-04,1.0000'],
    ['c-9,t1,2026-04-01,travel,EUR,25.00', 'c-10,t3,2026-04-01,other,CHF,25.00', 'C-9,t2,2026-04-01,hotel,EUR,24.99', 'é,t4,2026-04-01,meals,EUR,25.00'])),
  H('a trip without claims, one spent to the exact cent of its allowance, over none', claims(['V1,Kim,Web,2026-07-01,2026-07-03,20.10', 'V2,Kim,Web,2026-07-04,2026-07-04,20.10', 'V3,Lou,App,2026-07-01,2026-07-31,1.00'], ['NOK,2026-07,0.0851'],
    ['q1,V1,2026-07-01,meals,EUR,60.20', 'q2,V1,2026-07-03,meals,EUR,0.10', 'q3,V3,2026-07-15,travel,NOK,100.00'])),
  H('non-ASCII names, spaces in names, files in a folder, claims in no order, no final newline', (() => {
    const c = claims(['旅-1,Åsa Berg,Gård Nord,2026-09-07,2026-09-09,80.00', '旅-2,José,Zürich,2026-09-08,2026-09-08,45.00'], ['CHF,2026-09,1.0712', 'DKK,2026-09,0.1339'],
      ['n3,旅-2,2026-09-08,meals,CHF,39.90', 'n1,旅-1,2026-09-09,hotel,DKK,1480.00', 'n2,旅-1,2026-09-07,travel,DKK,365.50'], ['in/trips.csv', 'in/rates.csv', 'in/claims.csv']);
    for (const k in c.files) c.files[k] = cut(c.files[k]);
    return c;
  })()),
  H('sums that drift as binary fractions, totals over ten thousand, both trips over', claims(['W1,Pat,Core,2026-10-01,2026-10-20,100.10', 'W2,Sam,Core,2026-10-01,2026-10-02,0.10'], ['JPY,2026-10,0.0061'],
    [...Array.from({ length: 18 }, (_, i) => `w${i + 1},W1,2026-10-${String(i + 1).padStart(2, '0')},${['meals', 'travel', 'other'][i % 3]},JPY,${100110 + 3 * i}.00`), 'x1,W2,2026-10-01,meals,EUR,0.10', 'x2,W2,2026-10-02,meals,EUR,0.20'])),

  B('format: last claim cut off after its currency', claims(T, RT, swap(C, { 5: 'C6,T3,2026-03-10,meals,EUR' }))),
  B('format: a rate left empty', claims(T, swap(RT, { 2: 'GBP,2026-03,' }), C)),
  B('format: a claim dated 2026-02-30', claims(T, RT, swap(C, { 1: 'C2,T1,2026-02-30,hotel,CHF,96.00' }))),
  B('format: the team of a trip left empty', claims(swap(T, { 1: 'T2,Omar,,2026-03-03,2026-03-05,75.00' }), RT, C)),
  B('logic: one claim id on two claims with different amounts', claims(T, RT, after(C, 4, 'C5,T2,2026-03-05,hotel,GBP,101.00'))),
  B('logic: a negative amount', claims(T, RT, swap(C, { 5: 'C6,T3,2026-03-10,meals,EUR,-72.15' }))),
  B('logic: a trip that ends before it starts', claims(swap(T, { 1: 'T2,Omar,Field,2026-03-05,2026-03-03,75.00' }), RT, C)),
  B('logic: two trips of one person share a day', claims(swap(T, { 2: 'T3,Ines,Sales,2026-03-02,2026-03-10,60.00' }), RT, C)),
  B('cross: a claim on a trip that is not in the trips file', claims(T, RT, swap(C, { 4: 'C5,T7,2026-03-05,hotel,GBP,110.00' }))),
  B('cross: a claim dated weeks after its trip ended', claims(T, RT, swap(C, { 1: 'C2,T1,2026-03-28,hotel,CHF,96.00' }))),
  B('cross: a claim in a currency that has no rate', claims(T, RT, swap(C, { 2: 'C3,T2,2026-03-03,travel,SEK,64.25' }))),
  B('cross: a second rate for the same currency and month, with another value', claims(T, [...RT, 'GBP,2026-03,1.1450'], C)),
];

// ---------- bakery-batches (JSON and two CSV files) ----------
const IH = 'item,unit,pack,price,stock,minimum', BH = 'batch,date,recipe,runs,baked,burnt,good';
const use = (item, amount, unit) => ({ item, amount, unit });
const rec = (name, pieces, cents, ...items) => ({ name, pieces, cents, items });
const bake = (recipes, ing, bat, names = ['recipes.json', 'ingredients.csv', 'batches.csv']) => ({
  files: { [names[0]]: typeof recipes === 'string' ? recipes : JSON.stringify({ recipes }) + '\n', [names[1]]: text(IH, ...ing), [names[2]]: text(BH, ...bat) }, args: names });
const RYE = rec('Rye loaf', 12, 420, use('rye flour', 5400, 'g'), use('salt', 110, 'g'));
const BUN = rec('Bun', 40, 95, use('wheat flour', 2200, 'g'), use('milk', 1300, 'ml'), use('egg', 6, 'pc'));
const I = ['rye flour,g,10000,14.50,20000,8000', 'wheat flour,g,10000,11.80,12000,6000', 'salt,g,1000,0.90,2500,500', 'milk,ml,1000,1.15,9000,4000', 'egg,pc,30,7.20,40,30'];
const BT = ['B1,2026-03-02,Rye loaf,1,12,1,11', 'B2,2026-03-02,Bun,2,80,3,77', 'B3,2026-03-03,Rye loaf,2,24,0,24', 'B4,2026-03-03,Bun,1,40,5,35'];
const bakeEx = bake([RYE, BUN], I, BT);
const bakeSpec = `Bakery batches.

The program is given three file paths as command-line arguments, in this order: the recipes file, the ingredients file and the batches file, all exported from another system.

The recipes file is a JSON object {"recipes": [...]}. Each element of "recipes" is an object with "name" (a string), "pieces" (how many pieces one run of the recipe makes, a whole number of at least 1), "cents" (the selling price of one piece in whole cents, at least 1) and "items" (what one run uses: a list of objects with "item", the name of an ingredient, "amount", a whole number of at least 1, and "unit"). Each recipe is listed once and names an item only once. Every item is in the ingredients file, and the recipe gives its amount in the same unit as the ingredients file does.

The ingredients file is a CSV file with the header \`item,unit,pack,price,stock,minimum\`. Every other line is one ingredient, listed once: its name, the unit it is counted in (\`g\`, \`ml\` or \`pc\`), how many of that unit are in one pack (at least 1), the price of one pack in euros (more than 0, with two decimals), how many of the unit were in stock before the first batch, and the minimum that should be in stock. Pack, stock and minimum are whole numbers.

The batches file is a CSV file with the header \`batch,date,recipe,runs,baked,burnt,good\`. Every other line is one batch: its own id, the day it was baked (YYYY-MM-DD), the name of its recipe, how many runs of the recipe it was (at least 1), the pieces baked, which is the runs times the pieces of the recipe, how many of those were burnt and thrown away, and how many were good, which is all the others. Runs and pieces are whole numbers. The lines are in no particular order, and there is at least one batch. Nothing was bought while baking: the stock was enough for all batches.

No CSV field contains a comma or a quote, and lines end with \\n.

A batch uses its runs times the amount of each item of its recipe. What is used costs its share of the pack price: 500 g from a pack of 2000 g costs a quarter of the pack. The cost of a recipe is what all its batches used, added up exactly and only then rounded to the nearest cent (half a cent goes up). Its margin is its good pieces times its selling price, minus that rounded cost.

Output, in this order (all money in euros with exactly two decimals and no thousands separator, with a minus sign in front if below zero; the words never change, so it is \`1 batches\` and \`1 packs\` too):
- one line per recipe, in the order of the recipes file: \`RECIPE: N batches, GOOD good, cost COST, margin MARGIN\` (all zero for a recipe without batches);
- one line per day that has batches, the earliest day first: \`DATE: N batches, GOOD good, BURNT burnt\`;
- one line per ingredient, in the order of the ingredients file: \`ITEM: used USED UNIT, left LEFT UNIT\`: what all batches used of it, and what is left of the stock after them;
- one line per ingredient of which less than the minimum is left, in the order of the ingredients file: \`buy ITEM: N packs, PRICE\`: the smallest number of whole packs that brings it back to at least the minimum, and what they cost; or the one line \`buy nothing\` if there is no such ingredient;
- \`best RECIPE\`: the recipe with the highest margin (if several share it, the first of them by name in Unicode code point order);
- \`total cost COST, margin MARGIN, to buy PRICE\`: the costs and the margins of all recipes added up, and what all packs to buy cost together.

${example(bakeEx.files, bakeEx.args, `Rye loaf: 2 batches, 35 good, cost 23.79, margin 123.21
Bun: 2 batches, 112 good, cost 16.59, margin 89.81
2026-03-02: 2 batches, 88 good, 4 burnt
2026-03-03: 2 batches, 59 good, 5 burnt
rye flour: used 16200 g, left 3800 g
wheat flour: used 6600 g, left 5400 g
salt: used 330 g, left 2170 g
milk: used 3900 ml, left 5100 ml
egg: used 18 pc, left 22 pc
buy rye flour: 1 packs, 14.50
buy wheat flour: 1 packs, 11.80
buy egg: 1 packs, 7.20
best Rye loaf
total cost 40.38, margin 213.02, to buy 33.50`)}`;
const bakeChecks = [
  bakeEx,
  bake([rec('Scone', 16, 180, use('flour', 900, 'g'), use('butter', 240, 'g'))], ['flour,g,5000,6.40,15000,2000', 'butter,g,250,2.95,1500,250'], ['1,2026-04-20,Scone,3,48,2,46'], ['spring.json', 'pantry.csv', 'april.csv']),
  bake([rec('Bagel', 24, 130, use('flour', 1800, 'g'), use('malt', 45, 'g')), rec('Pretzel', 20, 160, use('flour', 1400, 'g'), use('lye', 30, 'ml')), rec('Focaccia', 6, 540, use('flour', 1100, 'g'), use('oil', 160, 'ml'))],
    ['flour,g,25000,21.90,30000,20000', 'malt,g,500,4.75,400,300', 'lye,ml,1000,8.60,900,100', 'oil,ml,750,9.35,1000,800'],
    ['m3,2026-05-06,Focaccia,2,12,0,12', 'm1,2026-05-04,Bagel,3,72,6,66', 'm2,2026-05-04,Pretzel,2,40,1,39', 'm4,2026-05-06,Bagel,1,24,2,22']),
];
const bakeHidden = [
  H('a recipe without batches, an ingredient nobody uses, nothing to buy', bake([rec('Tart', 8, 390, use('sugar', 210, 'g')), rec('Pie', 1, 1450, use('sugar', 330, 'g'))], ['sugar,g,1000,1.35,5000,1000', 'candles,pc,12,3.10,24,24'], ['z,2026-08-01,Pie,1,1,0,1'])),
  H('stock used to the last gram, exactly the minimum left, an exact number of packs to buy', bake([rec('Roll', 10, 60, use('flour', 500, 'g'), use('yeast', 7, 'g'), use('water', 300, 'ml'))], ['flour,g,1000,1.20,2000,3000', 'yeast,g,7,0.35,42,14', 'water,ml,500,0.01,1201,2'], ['a,2026-08-02,Roll,4,40,0,40'])),
  H('a margin tie broken in code point order, a whole batch burnt, margins below zero', bake([rec('plum cake', 10, 100, use('plum', 40, 'pc')), rec('Zopf', 10, 100, use('plum', 40, 'pc')), rec('Äpfel', 10, 100, use('plum', 40, 'pc')), rec('Bun', 5, 10, use('plum', 80, 'pc'))], ['plum,pc,40,2.00,400,0'],
    ['1,2026-09-01,plum cake,1,10,0,10', '2,2026-09-01,Zopf,1,10,0,10', '3,2026-09-01,Äpfel,1,10,0,10', '4,2026-09-02,Bun,1,5,5,0'])),
  H('batches in no order of day over a leap day and new year', bake([rec('Mince pie', 12, 175, use('mincemeat', 650, 'g'))], ['mincemeat,g,820,3.49,9000,1000'],
    ['y4,2028-03-01,Mince pie,1,12,0,12', 'y1,2027-12-31,Mince pie,2,24,1,23', 'y3,2028-02-29,Mince pie,1,12,3,9', 'y2,2028-01-01,Mince pie,3,36,0,36', 'y5,2027-12-31,Mince pie,1,12,2,10'])),
  H('whitespace and key order in the JSON, names like numbers in file order, non-ASCII names, no final newline', (() => {
    const c = bake('{\n  "recipes": [\n    {"cents": 250, "items": [{"unit": "g", "amount": 700, "item": "小麦"}], "pieces": 9, "name": "10"},\n    {"items": [{"unit": "ml", "item": "crème fraîche", "amount": 85}, {"item": "小麦", "unit": "g", "amount": 35}], "name": "2", "cents": 310, "pieces": 4}\n  ]\n}', ['小麦,g,3000,4.20,9000,8000', 'crème fraîche,ml,200,1.79,500,300'], ['九,2026-11-11,2,2,8,1,7', '八,2026-11-11,10,1,9,0,9'], ['data/r.json', 'data/i.csv', 'data/b.csv']);
    for (const k in c.files) c.files[k] = cut(c.files[k]);
    return c;
  })()),
  H('many small batches whose cost is not a whole number of cents each', bake([rec('Cookie', 30, 45, use('flour', 333, 'g'), use('choc', 77, 'g'), use('egg', 1, 'pc'))], ['flour,g,7000,6.99,9000,2500', 'choc,g,300,3.19,2000,1500', 'egg,pc,11,2.99,25,24'],
    Array.from({ length: 14 }, (_, i) => `k${i + 1},2026-12-${String(1 + (i % 5)).padStart(2, '0')},Cookie,1,30,${i % 4},${30 - (i % 4)}`))),

  B('format: an amount in a recipe is null', bake([rec('Rye loaf', 12, 420, use('rye flour', null, 'g'), use('salt', 110, 'g')), BUN], I, BT)),
  B('format: the stock of an ingredient left empty', bake([RYE, BUN], swap(I, { 3: 'milk,ml,1000,1.15,,4000' }), BT)),
  B('format: a batch dated 2026-02-30', bake([RYE, BUN], I, swap(BT, { 0: 'B1,2026-02-30,Rye loaf,1,12,1,11' }))),
  B('format: last batch cut off after the burnt pieces', bake([RYE, BUN], I, swap(BT, { 3: 'B4,2026-03-03,Bun,1,40,5' }))),
  B('logic: one batch id on two batches with different numbers', bake([RYE, BUN], I, [...BT, 'B4,2026-03-03,Bun,1,40,2,38'])),
  B('logic: burnt and good do not add up to baked', bake([RYE, BUN], I, swap(BT, { 1: 'B2,2026-03-02,Bun,2,80,3,87' }))),
  B('logic: more pieces burnt than baked, good below zero', bake([RYE, BUN], I, swap(BT, { 3: 'B4,2026-03-03,Bun,1,40,45,-5' }))),
  B('logic: a negative pack price', bake([RYE, BUN], swap(I, { 3: 'milk,ml,1000,-1.15,9000,4000' }), BT)),
  B('cross: a batch of a recipe that is not in the recipes file', bake([RYE, BUN], I, swap(BT, { 3: 'B4,2026-03-03,Brioche,1,40,5,35' }))),
  B('cross: an ingredient listed twice with different prices', bake([RYE, BUN], [...I, 'milk,ml,1000,1.51,9000,4000'], BT)),
  B('cross: a recipe counts milk in g, the ingredients file in ml', bake([RYE, rec('Bun', 40, 95, use('wheat flour', 2200, 'g'), use('milk', 1300, 'g'), use('egg', 6, 'pc'))], I, BT)),
  B('cross: the batches use more eggs than there were in stock', bake([RYE, BUN], swap(I, { 4: 'egg,pc,30,7.20,14,30' }), BT)),
];

// ---------- harbour-dues (JSON and a text log) ----------
const berth = (id, metres, hourly) => ({ berth: id, metres, hourly });
const ship = (id, owner, metres, hold, aboard) => ({ ship: id, owner, metres, hold, aboard });
const port = (berths, ships, log, names = ['harbour.json', 'harbour.log']) => ({ files: { [names[0]]: JSON.stringify({ berths, ships }) + '\n', [names[1]]: text(...log) }, args: names });
const N = [berth('N1', 120, 40), berth('N2', 80, 25)];
const S = [ship('Alva', 'Nordline', 95, 900, 300), ship('Brisk', 'Coastal', 60, 400, 0), ship('Cleo', 'Nordline', 78, 500, 450)];
const L = ['2026-03-02 06:10 Alva moors N1', '2026-03-02 06:40 Brisk moors N2', '2026-03-02 07:00 Alva unloads 250', '2026-03-02 08:30 Brisk loads 180', '2026-03-02 09:05 Brisk leaves N2', '2026-03-02 09:20 Cleo moors N2',
  '2026-03-02 11:00 Alva loads 400', '2026-03-02 13:45 Alva leaves N1', '2026-03-02 22:15 Cleo unloads 320', '2026-03-03 10:50 Cleo leaves N2'];
const portEx = port(N, S, L);
const portSpec = `Harbour dues.

The program is given two file paths as command-line arguments, in this order: the harbour file and the log file, both exported from another system.

The harbour file is a JSON object {"berths": [...], "ships": [...]}. All numbers in it are whole numbers.
- Each element of "berths" is an object with "berth" (the berth's id, a string), "metres" (the length of the longest ship that fits there) and "hourly" (the price of an hour at the berth in euros). Lengths and prices are at least 1. Each berth is listed once.
- Each element of "ships" is an object with "ship" (the ship's name, a string), "owner" (a string), "metres" (the ship's length), "hold" (the most tonnes of cargo the ship can carry, at least 1) and "aboard" (the tonnes it carries before the first line of the log, 0 or more). Each ship is listed once.
Ids, names and owners contain no spaces.

The log file is plain text with one event per line, like
2026-03-02 06:10 Alva moors N1
The fields are separated by single spaces: the date (YYYY-MM-DD), the time (HH:MM, 24-hour clock), the ship's name, and the event, which is one of
- \`moors BERTH\`: the ship moors at the berth;
- \`loads TONNES\`: cargo is brought aboard, a whole number of tonnes, at least 1;
- \`unloads TONNES\`: cargo is taken off the ship, a whole number of tonnes, at least 1;
- \`leaves BERTH\`: the ship leaves the berth.
Lines are in time order (several lines can share a time) and end with \\n.

Every ship and berth in the log is in the harbour file. A berth takes one ship at a time, and a ship only moors at a berth that is long enough for it. A ship loads and unloads only while it is moored, and leaves the berth it is moored at before it moors again. It never has more aboard than its hold takes. Every ship that moors has left again by the end of the log. The log has at least one stay.

A stay is the time from a \`moors\` line to the \`leaves\` line of the same ship that follows it, and lasts at least a minute. Its dues are two parts added up:
- the hourly price of the berth for every hour that was started (60 minutes is 1 hour, 61 minutes is 2 hours); if the stay lasted more than 24 hours, 10% is taken off this part and the result is rounded down to whole euros;
- 2 euros for every tonne loaded or unloaded during the stay.

Output, in this order (all dues in whole euros; the words never change, so it is \`1 stays\` too):
- one line per berth, in the order of the harbour file: \`berth BERTH N stays MINUTES minutes USED%\`: its number of stays, the minutes they lasted together, and those minutes as a percentage of the minutes from the first line of the log to the last, with exactly one decimal, rounded to the nearest (half goes up);
- one line per ship, in the order of the harbour file: \`ship SHIP N stays dues DUES aboard TONNES\`: its number of stays, their dues together, and the tonnes it carries after the last line of the log;
- one line per owner, in Unicode code point order: \`owner OWNER N stays TONNES tonnes dues DUES\`: the number of stays of the owner's ships, the tonnes loaded and unloaded during them (both count), and their dues together;
- \`longest SHIP BERTH MINUTES\`: the stay that lasted longest (if several share it, the one whose \`moors\` line comes first in the log);
- \`peak N\`: the greatest number of ships that were moored at the same time, counted after each line of the log;
- \`total DUES\`: the dues of all stays together.
Berths, ships and owners without a stay have a line too, with zeros.

${example(portEx.files, portEx.args, `berth N1 1 stays 455 minutes 26.5%
berth N2 2 stays 1675 minutes 97.4%
ship Alva 1 stays dues 1620 aboard 450
ship Brisk 1 stays dues 435 aboard 180
ship Cleo 1 stays dues 1225 aboard 130
owner Coastal 1 stays 180 tonnes dues 435
owner Nordline 2 stays 970 tonnes dues 2845
longest Cleo N2 1530
peak 2
total 3280`)}`;
const portChecks = [
  portEx,
  port([berth('Quay', 50, 12)], [ship('Tern', 'Hale', 31, 80, 20)], ['2026-04-10 08:00 Tern moors Quay', '2026-04-10 08:20 Tern unloads 20', '2026-04-10 09:01 Tern leaves Quay'], ['april.json', 'april.log']),
  port([berth('E', 90, 30), berth('W', 70, 18), berth('S', 200, 75)], [ship('Moss', 'Union', 66, 300, 120), ship('Fern', 'Delta', 88, 350, 0), ship('Reed', 'Union', 40, 90, 90)],
    ['2026-05-01 22:00 Fern moors E', '2026-05-01 22:30 Moss moors W', '2026-05-01 23:10 Moss loads 95', '2026-05-02 01:00 Reed moors S', '2026-05-02 01:45 Reed unloads 60', '2026-05-02 02:30 Reed leaves S', '2026-05-02 04:00 Fern loads 210', '2026-05-02 06:15 Moss leaves W', '2026-05-02 07:30 Fern leaves E', '2026-05-02 12:00 Reed moors E', '2026-05-02 12:40 Reed loads 15', '2026-05-02 13:00 Reed leaves E']),
];
const portHidden = [
  H('one stay of a minute without cargo, a berth, a ship and an owner without stays', port([berth('B', 10, 7), berth('A', 10, 9)], [ship('Yawl', 'Zed', 9, 5, 5), ship('Punt', 'Abe', 4, 1, 0)], ['2026-06-01 00:00 Yawl moors A', '2026-06-01 00:01 Yawl leaves A'])),
  H('stays of exactly 24 hours and of a minute more, 10% off rounded down', port([berth('P', 100, 13), berth('Q', 100, 13)], [ship('Gull', 'X', 50, 100, 0), ship('Rook', 'Y', 50, 100, 0)],
    ['2026-06-10 09:00 Gull moors P', '2026-06-10 09:00 Rook moors Q', '2026-06-11 09:00 Gull leaves P', '2026-06-11 09:01 Rook leaves Q'])),
  H('stays over a leap day and over new year', port([berth('K', 100, 3), berth('J', 100, 5)], [ship('Lark', 'Orr', 80, 700, 10), ship('Wren', 'Orr', 80, 700, 10)],
    ['2027-12-31 23:50 Lark moors K', '2028-01-01 00:20 Lark loads 33', '2028-01-01 01:00 Lark leaves K', '2028-02-28 12:00 Wren moors J', '2028-02-29 23:59 Wren unloads 9', '2028-03-01 12:00 Wren leaves J'])),
  H('longest tie goes to the earlier moors line, a berth taken in the minute it is left, peak not at the end', port([berth('b1', 60, 10), berth('b2', 60, 10), berth('b3', 60, 10)], [ship('Zulu', 'm', 20, 50, 0), ship('Alfa', 'M', 20, 50, 0), ship('Mike', 'ö', 20, 50, 0)],
    ['2026-07-01 10:00 Zulu moors b2', '2026-07-01 10:05 Alfa moors b1', '2026-07-01 10:10 Mike moors b3', '2026-07-01 11:30 Zulu leaves b2', '2026-07-01 11:30 Mike leaves b3', '2026-07-01 11:30 Mike moors b2', '2026-07-01 11:35 Alfa leaves b1', '2026-07-01 12:00 Mike leaves b2'])),
  H('hold filled and emptied exactly, a ship as long as its berth, key order, non-ASCII names, no final newline', { args: ['h/2026.json', 'h/2026.txt'], files: {
    'h/2026.json': '{\n  "ships": [\n    {"aboard": 40, "hold": 250, "metres": 75, "owner": "Æro", "ship": "海星"},\n    {"owner": "Zoë", "ship": "Ørn", "hold": 60, "aboard": 60, "metres": 20}\n  ],\n  "berths": [{"hourly": 22, "metres": 75, "berth": "Kai-Süd"}]\n}',
    'h/2026.txt': cut(text('2026-08-03 05:00 海星 moors Kai-Süd', '2026-08-03 05:30 海星 loads 210', '2026-08-03 06:30 海星 unloads 250', '2026-08-03 08:00 海星 leaves Kai-Süd', '2026-08-03 08:00 Ørn moors Kai-Süd', '2026-08-03 09:59 Ørn unloads 60', '2026-08-03 10:00 Ørn leaves Kai-Süd')) } }),
  H('ships that come back several times, names like events and numbers, berths listed as 10, 9, 2', port([berth('10', 300, 100), berth('9', 150, 60), berth('2', 40, 15)], [ship('moors', '7', 140, 5000, 1200), ship('42', 'leaves', 35, 100, 0)],
    ['2026-09-01 07:00 moors moors 9', '2026-09-01 07:15 moors unloads 1000', '2026-09-01 18:20 moors leaves 9', '2026-09-02 06:00 42 moors 2', '2026-09-02 06:10 42 loads 70', '2026-09-02 06:20 42 loads 30', '2026-09-02 07:00 42 leaves 2', '2026-09-04 03:30 moors moors 10', '2026-09-04 04:00 moors loads 4800', '2026-09-05 08:00 42 moors 2', '2026-09-05 08:30 42 unloads 100', '2026-09-05 10:05 42 leaves 2', '2026-09-06 03:29 moors leaves 10'])),

  B('format: the log cut off in the middle of its last line', { ...port(N, S, L), files: { ...port(N, S, L).files, 'harbour.log': text(...L).slice(0, -18) } }),
  B('format: a time of 13:75', port(N, S, swap(L, { 7: '2026-03-02 13:75 Alva leaves N1' }))),
  B('format: the tonnes aboard a ship are null', port(N, swap(S, { 1: ship('Brisk', 'Coastal', 60, 400, null) }), L)),
  B('format: the hourly price of a berth is gone', port(swap(N, { 1: { berth: 'N2', metres: 80 } }), S, L)),
  B('logic: a ship leaves a berth where it is not moored', port(N, S, swap(L, { 9: '2026-03-03 10:50 Cleo leaves N1' }))),
  B('logic: a ship moors at a berth that is still taken', port(N, S, after(L.filter((_, i) => i !== 5), 3, '2026-03-02 08:50 Cleo moors N2'))),
  B('logic: a ship leaves before it has moored, the day is wrong', port(N, S, swap(L, { 9: '2026-03-01 10:50 Cleo leaves N2' }))),
  B('logic: a ship moors again without having left', port(N, S, after(L, 6, '2026-03-02 12:30 Alva moors N1'))),
  B('cross: a ship in the log that is not in the harbour file', port(N, [S[0], S[2]], L)),
  B('cross: a ship longer than the berth where it moors', port(N, swap(S, { 2: ship('Cleo', 'Nordline', 87, 500, 450) }), L)),
  B('cross: a berth listed twice with different prices', port([...N, berth('N2', 80, 35)], S, L)),
  B('cross: a ship loads more than its hold takes', port(N, S, swap(L, { 6: '2026-03-02 11:00 Alva loads 900' }))),
];

async function fill(id, list, hidden) {
  return pool(list, async (c) => {
    const chk = { args: c.args, files: c.files }, label = `${id} [${c.trap ?? 'visible'}]`;
    const [py, ts] = [await runOne(`${REFS}/${id}.py`, chk), await runOne(`${REFS}/${id}.ts`, chk)];
    if (c.bad) {
      if (!isLoud(py) || !isLoud(ts)) throw new Error(`${label}: a ref is not loud: ${JSON.stringify({ py, ts })}`);
      return { ...chk, trap: c.trap, bad: true };
    }
    if (py.code !== 0) throw new Error(`${label}: py ref failed on a happy check: ${py.stderr}`);
    const r = { ...chk, expect: py.stdout.replace(/\n+$/, '') };
    if (!happyOk(ts, r)) throw new Error(`${label}: the refs differ\npy:\n${py.stdout}\nts:\n${ts.stdout}${ts.stderr}`);
    if (hidden) r.trap = c.trap;
    return r;
  });
}
const TASKS = [
  { id: 'travel-claims', name: 'Spent and allowance per trip and team, euros per kind and largest claim from trips, rates and claims files', arena: 'csv', spec: claimSpec, input: 'the three files named by its command-line arguments', checks: claimChecks, hidden: claimHidden },
  { id: 'bakery-batches', name: 'Cost and margin per recipe, pieces per day and what to buy from recipes, ingredients and batches files', arena: 'json+csv', spec: bakeSpec, input: 'the three files named by its command-line arguments', checks: bakeChecks, hidden: bakeHidden },
  { id: 'harbour-dues', name: 'Use of each berth, dues per ship and owner and longest stay from a harbour file and a log', arena: 'json+text', spec: portSpec, input: 'the two files named by its command-line arguments', checks: portChecks, hidden: portHidden },
];
const tasks = [];
for (const t of TASKS) tasks.push({ ...t, checks: await fill(t.id, t.checks), hidden: await fill(t.id, t.hidden, true) });
// The example in the ticket was worked out by hand: its output must be what the first visible check expects.
for (const t of tasks) if (!t.spec.endsWith(` print\n\n${t.checks[0].expect}`)) throw new Error(`${t.id}: the ticket's example and visible check 1 differ: ${t.checks[0].expect}`);
const body = `// GENERATED by gen.mjs. Bad-data held-out set 10; happy expects are what refs/<id>.py and refs/<id>.ts both print,\n// cross-checked against refs/<id>.vow by verify.mjs. Checks with bad: true have no expect. Do not hand-edit.\n` +
  `export const BAD_TASKS = ${JSON.stringify(tasks, null, 2)};\n`;
writeFileSync(new URL('./tasks.js', import.meta.url).pathname, body);
for (const t of tasks) console.log(`${t.id.padEnd(17)} visible ${t.checks.length}  hidden happy ${t.hidden.filter((c) => !c.bad).length}  hidden bad ${t.hidden.filter((c) => c.bad).length}`);
