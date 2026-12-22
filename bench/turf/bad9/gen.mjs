// Bad-data bench, held-out set 9 (2026-12-22): three fresh happy-path-only tickets, built the same
// way as bench/turf/bad through bad8. The traps are a mix of mistakes a real export has, half format
// problems and half well-formed data that breaks a rule the ticket states as a plain fact; no one kind
// is the centre. Expected outputs come from refs/<id>.py; the first visible check must also equal the
// example written out in the ticket, and verify.mjs cross-checks refs/<id>.ts and .vow and proves all
// three refs are loud on every bad check.
//   node bench/turf/bad9/gen.mjs   -> writes tasks.js
import { writeFileSync } from 'node:fs';
import { runOne, isLoud } from '../bad/lib.mjs';
const REFS = new URL('./refs', import.meta.url).pathname;
const H = (trap, stdin) => ({ stdin, trap });
const B = (trap, stdin) => ({ stdin, trap, bad: true });

// ---------- grain-silos (CSV, Python's turf) ----------
const siloSpec = `Grain silos.

Standard input is a CSV export from another system. The first line is the header \`silo,farm,entry,kind,tonnes,level\`. Every other line is one entry in the book of a silo: the silo's id, the farm it stands on, the number of the entry, its kind (\`in\` for grain loaded into the silo, \`out\` for grain drawn from it), the tonnes loaded or drawn (more than 0) and the level, which is the tonnes in the silo after the entry. Tonnes and level always have two decimals, like 45.25. No field contains a comma or a quote. Lines end with \\n.

Every silo stands on one farm and is empty before its first entry. The entries of a silo are numbered 1, 2, 3 and so on in the order they appear, and the lines of different silos can be mixed. The level is the silo's level before the entry plus the tonnes loaded or minus the tonnes drawn, and no more can be drawn than the silo holds.

Output (all tonnes with exactly two decimals and no thousands separator):
- one line per farm, in farm order by Unicode code point: \`FARM IN OUT HELD\`: the tonnes loaded into its silos, the tonnes drawn from them, and the tonnes they hold together after their last entries;
- then \`total HELD\`: the tonnes held by all silos after their last entries;
- then \`highest SILO LEVEL\`: the silo that had the highest level after any of its entries, with that level (if several share it, the first of them by silo id in Unicode code point order).

Example: standard input
silo,farm,entry,kind,tonnes,level
S-1,North,1,in,120.50,120.50
S-2,South,1,in,80.00,80.00
S-1,North,2,out,45.25,75.25
S-3,North,1,in,60.00,60.00
S-1,North,3,in,30.00,105.25
S-2,South,2,out,12.75,67.25
prints
North 210.50 45.25 165.25
South 80.00 12.75 67.25
total 232.50
highest S-1 120.50`;

const SHDR = 'silo,farm,entry,kind,tonnes,level\n';
const book = (...rows) => SHDR + rows.map((r) => r + '\n').join('');
const SGOOD = ['S-1,North,1,in,120.50,120.50', 'S-2,South,1,in,80.00,80.00', 'S-1,North,2,out,45.25,75.25', 'S-3,North,1,in,60.00,60.00', 'S-1,North,3,in,30.00,105.25', 'S-2,South,2,out,12.75,67.25'];
const sWith = (i, row) => book(...SGOOD.map((r, j) => (j === i ? row : r)));
const siloChecks = [
  book(...SGOOD),
  book('K1,Mill,1,in,33.40,33.40', 'K1,Mill,2,out,3.15,30.25'),
  book('G2,West,1,in,210.00,210.00', 'G1,East,1,in,95.75,95.75', 'G2,West,2,out,60.50,149.50', 'G4,East,1,in,140.20,140.20', 'G2,West,3,in,75.25,224.75', 'G4,East,2,out,40.20,100.00'),
];
const siloHidden = [
  H('one silo filled and emptied, highest level in the middle', book('A,Hill,1,in,10.00,10.00', 'A,Hill,2,in,15.50,25.50', 'A,Hill,3,out,25.50,0.00')),
  H('farm order by code point', book('1,b,1,in,1.00,1.00', '2,B,1,in,2.00,2.00', '3,AB,1,in,3.00,3.00', '4,Öst,1,in,4.00,4.00', '5,A,1,in,5.00,5.00', '6,Z,1,in,6.00,6.00')),
  H('highest tie broken by code point, one silo at the top level twice', book('s-1,Low,1,in,50.00,50.00', 'S-9,Low,1,in,50.00,50.00', 'S-9,Low,2,out,20.00,30.00', 'S-9,Low,3,in,20.00,50.00', 'S-10,Low,1,in,50.00,50.00')),
  H('amounts that drift as binary fractions, a few hundredths of a tonne', book('F1,Dale,1,in,0.10,0.10', 'F1,Dale,2,in,0.20,0.30', 'F1,Dale,3,out,0.23,0.07', 'F2,Dale,1,in,1.15,1.15', 'F2,Dale,2,out,1.10,0.05', 'F3,Moor,1,in,8.41,8.41', 'F3,Moor,2,out,8.40,0.01')),
  H('non-ASCII names, a farm name with a space, no final newline', SHDR + '倉-1,Gård Nord,1,in,72.30,72.30\nÆ-2,Åkra,1,in,41.05,41.05\n倉-1,Gård Nord,2,out,2.35,69.95\nÆ-2,Åkra,2,in,60.00,101.05'),
  H('more than nine entries, totals over a thousand', book(...Array.from({ length: 12 }, (_, i) => `T-7,Plain,${i + 1},in,950.25,${(950.25 * (i + 1)).toFixed(2)}`), 'T-7,Plain,13,out,11000.00,403.00', 'T-70,Plain,1,in,1200.00,1200.00')),
  B('tonnes and level both ---', sWith(5, 'S-2,South,2,out,---,---')),
  B('farm empty on the only entry of a silo', sWith(3, 'S-3,,1,in,60.00,60.00')),
  B('last row cut off after 3 fields', sWith(5, 'S-2,South,2')),
  B('a web sign-in page instead of the export', '<!DOCTYPE html>\n<html>\n<head><title>Sign in</title></head>\n<body>\n<p>Your session has ended. Sign in to continue.</p>\n</body>\n</html>\n'),
  B('header only, no highest level', SHDR),
  B('last level of a silo does not follow from its entry', sWith(5, 'S-2,South,2,out,12.75,76.25')),
  B('two entries are absent, the numbers go from 1 to 4', book(...SGOOD.filter((_, j) => j !== 2).map((r) => r.replace('S-1,North,3', 'S-1,North,4')))),
  B('more grain drawn than the silo holds', sWith(5, 'S-2,South,2,out,92.75,-12.75')),
  B('a draw of a negative number of tonnes', sWith(5, 'S-2,South,2,out,-12.75,92.75')),
  B('one silo on two farms', sWith(4, 'S-1,South,3,in,30.00,105.25')),
];

// ---------- river-basins (JSON, TypeScript's turf) ----------
const riverSpec = `River basins.

Arg 1 is a JSON object exported from another system: {"rivers": [...]}. Each element of "rivers" is an object with "name" (a string), "km" (the river's length from its source to its mouth in whole kilometres, at least 1), "into" (the name of the river in the list that it flows into, or null if it flows into the sea) and "at" (the point where it joins that river, in whole kilometres from that river's source, from 0 up to that river's length; null for a river that flows into the sea). Each river is listed once. Every river reaches the sea, directly or through other rivers. A river's basin is made up of the river itself, the rivers that flow into it, the rivers that flow into those, and so on.

The way from a river to the sea starts at the river's source and follows the river to its mouth, then follows the river it flows into from the point where it joins to that river's mouth, and so on to the sea.

Output:
- one line per river that flows into the sea, in the order of "rivers": \`RIVER COUNT KM\`: the number of rivers in its basin and their lengths added up;
- then \`longest RIVER KM\`: the river whose way to the sea is the longest, with the kilometres of that way (if several share it, the first of them by name in Unicode code point order).

Example: arg 1 = {"rivers":[{"name":"Arn","km":120,"into":null,"at":null},{"name":"Bel","km":95,"into":"Arn","at":80},{"name":"Cor","km":70,"into":null,"at":null},{"name":"Dun","km":20,"into":"Bel","at":15},{"name":"Eft","km":30,"into":"Cor","at":50}]} prints
Arn 3 235
Cor 2 100
longest Dun 140`;

const rv = (name, km, into = null, at = null) => ({ name, km, into, at });
const R = (...rivers) => JSON.stringify({ rivers });
const REX = [rv('Arn', 120), rv('Bel', 95, 'Arn', 80), rv('Cor', 70), rv('Dun', 20, 'Bel', 15), rv('Eft', 30, 'Cor', 50)];
const rWith = (i, r) => R(...REX.map((x, j) => (j === i ? r : x)));
const riverChecks = [
  [R(...REX)],
  [R(rv('Lune', 85), rv('Wenning', 27, 'Lune', 48))],
  [R(rv('Oda', 210), rv('Pim', 64, 'Oda', 30), rv('Quill', 48, 'Oda', 155), rv('Rill', 12, 'Quill', 6), rv('Sten', 33))],
];
const RH = (trap, a) => ({ args: [a], trap });
const RB = (trap, a) => ({ args: [a], trap, bad: true });
const chain = Array.from({ length: 12 }, (_, i) => (i ? rv(`c${i}`, 10 + i, i === 1 ? 'Main' : `c${i - 1}`, i) : rv('Main', 40)));
const riverHidden = [
  RH('one river of one kilometre', R(rv('Beck', 1))),
  RH('sea rivers kept in list order with number-like names, rivers listed before the one they flow into', R(rv('3', 8, '2', 10), rv('10', 25), rv('2', 31, '1', 4), rv('1', 40), rv('7', 5, '10', 20))),
  RH('joining at the very source and at the very mouth', R(rv('Ure', 50), rv('Vik', 9, 'Ure', 0), rv('Wye', 58, 'Ure', 50))),
  RH('longest tie broken by code point', R(rv('ash', 60), rv('Åsa', 60), rv('Oak', 40, 'ash', 40), rv('Elm', 55), rv('Fir', 15, 'Elm', 10))),
  RH('whitespace, key order, non-ASCII names, a name with a space', '{\n  "rivers": [\n    {"at": 100, "into": "Rio Grande Ø", "km": 77, "name": "長江"},\n    {"km": 340, "name": "Rio Grande Ø", "at": null, "into": null}\n  ]\n}'),
  RH('a chain twelve rivers deep, listed from the top', R(...chain.slice().reverse())),
  RB('invalid JSON (cut off)', R(...REX).slice(0, -45)),
  RB('a failure report instead of the export', JSON.stringify({ status: 'denied', message: 'export licence has expired', code: 402 })),
  RB('length of a river is null', rWith(4, rv('Eft', null, 'Cor', 50))),
  RB('a river that joins another has no at', rWith(1, { name: 'Bel', km: 95, into: 'Arn' })),
  RB('a river that flows into the sea has null for a name', R(...REX, rv(null, 64))),
  RB('a river flows into one that is not in the list', rWith(4, rv('Eft', 30, 'Fen', 50))),
  RB('a river listed twice with different lengths', R(...REX, rv('Cor', 77))),
  RB('two rivers flow into each other', R(...REX, rv('Gil', 18, 'Hop', 5), rv('Hop', 26, 'Gil', 11))),
  RB('a river joins beyond the end of the other river', rWith(1, rv('Bel', 95, 'Arn', 130))),
  RB('a river flows into the sea but has a joining point', rWith(1, rv('Bel', 95, null, 80))),
];

// ---------- lift-log (text, both turfs) ----------
const liftSpec = `Lift log.

Standard input is one day's log of the lifts in a building, exported from another system, one event per line, like
07:58:10 L1 go 0 5 310
The fields are separated by single spaces: the time (HH:MM:SS, 24-hour clock), the lift's id (no spaces), and the event, which is one of
- \`ready FLOOR LIMIT\`: the lift is switched on, standing at FLOOR, and can carry at most LIMIT kilograms;
- \`go FROM TO LOAD\`: the lift leaves floor FROM for a different floor TO, carrying LOAD kilograms;
- \`arrive FLOOR\`: the lift arrives at FLOOR.
Floors, limits and loads are whole numbers, 0 or more. Lines are in time order (several lines can share a time) and end with \\n.

Every lift has one \`ready\` line, before all its other lines. A lift always leaves from the floor where it is standing and arrives at the floor it left for before it leaves again, and every trip is over by the end of the log. A lift never leaves with a load above its limit. Several lifts can be moving at the same time.

A trip is one \`go\` and the \`arrive\` that follows it. It takes the seconds between those two lines, and it covers the number of floors between FROM and TO (from 5 to 2 is 3 floors).

Output:
- one line per lift, in lift order by Unicode code point: \`LIFT TRIPS FLOORS SECONDS SPARE\`: the number of its trips, the floors they cover together, the seconds they take together, and its limit minus the heaviest load it carried (its whole limit if it made no trips);
- then \`busiest FLOOR N\`: the floor with the most arrivals, over all lifts, with that number (if several share it, the lowest of them);
- then \`longest LIFT SECONDS\`: the lift that made the trip that took the longest, with its seconds (if several share it, the first of them by lift id in Unicode code point order).

Example: standard input
07:00:00 L1 ready 0 630
07:00:00 L2 ready 4 1000
07:58:10 L1 go 0 5 310
07:58:31 L1 arrive 5
07:59:02 L2 go 4 0 75
07:59:20 L2 arrive 0
08:00:05 L1 go 5 2 160
08:00:19 L1 arrive 2
08:01:00 L2 go 0 5 640
08:01:24 L2 arrive 5
prints
L1 2 8 35 320
L2 2 9 42 360
busiest 5 2
longest L2 24`;

const hl = (...rows) => rows.map((r) => r + '\n').join('');
const LGOOD = ['07:00:00 L1 ready 0 630', '07:00:00 L2 ready 4 1000', '07:58:10 L1 go 0 5 310', '07:58:31 L1 arrive 5', '07:59:02 L2 go 4 0 75', '07:59:20 L2 arrive 0', '08:00:05 L1 go 5 2 160', '08:00:19 L1 arrive 2', '08:01:00 L2 go 0 5 640', '08:01:24 L2 arrive 5'];
// The example with some lines replaced: { index: line }.
const lWith = (changes) => hl(...LGOOD.map((r, j) => changes[j] ?? r));
const lIns = (i, ...extra) => hl(...LGOOD.slice(0, i + 1), ...extra, ...LGOOD.slice(i + 1));
const liftChecks = [
  hl(...LGOOD),
  hl('06:30:00 A ready 1 450', '06:31:15 A go 1 3 80', '06:31:27 A arrive 3'),
  hl('09:00:00 E2 ready 0 800', '09:00:00 E1 ready 0 800', '09:04:10 E2 go 0 7 300', '09:04:12 E1 go 0 3 150', '09:04:26 E1 arrive 3', '09:04:41 E2 arrive 7', '09:05:00 E1 go 3 7 90', '09:05:17 E1 arrive 7'),
];
const liftHidden = [
  H('an empty lift, a trip that starts and ends in the same second', hl('10:00:00 Q ready 2 300', '10:00:00 Q go 2 1 0', '10:00:00 Q arrive 1')),
  H('lift order by code point, lifts that make no trips', hl('05:00:00 l1 ready 0 500', '05:00:00 L9 ready 3 400', '05:00:01 L10 ready 0 600', '05:00:01 Ö ready 0 700', '05:10:00 L9 go 3 0 120', '05:10:20 L9 arrive 0')),
  H('a load exactly at the limit, trips of two lifts across each other', hl('12:00:00 M ready 0 630', '12:00:00 N ready 9 630', '12:01:00 M go 0 9 630', '12:01:05 N go 9 0 629', '12:01:40 M arrive 9', '12:01:50 N arrive 0')),
  H('busiest tie goes to the lowest floor as a number (9 before 10)', hl('13:00:00 P ready 0 1000', '13:00:10 P go 0 10 200', '13:00:50 P arrive 10', '13:01:00 P go 10 9 200', '13:01:06 P arrive 9', '13:02:00 P go 9 10 340', '13:02:06 P arrive 10', '13:03:00 P go 10 9 0', '13:03:06 P arrive 9')),
  H('longest tie broken by code point, non-ASCII ids, no final newline', hl('14:00:00 塔 ready 0 900', '14:00:00 Vest ready 0 900', '14:00:00 Øst ready 0 900', '14:10:00 塔 go 0 4 410', '14:10:00 Øst go 0 6 55', '14:10:30 塔 arrive 4', '14:10:30 Øst arrive 6', '14:11:00 Vest go 0 2 70', '14:11:30 Vest arrive 2').replace(/\n$/, '')),
  H('from midnight to the last second of the day, a tall building, ids named like events and numbers', hl('00:00:00 go ready 100 2000', '00:00:00 7 ready 0 1000', '00:00:00 go go 100 0 1999', '09:09:08 7 go 0 88 400', '09:10:09 7 arrive 88', '23:59:59 go arrive 0')),
  B('load written ??', lWith({ 8: '08:01:00 L2 go 0 5 ??' })),
  B('impossible time 08:01:84 on an arrival', lWith({ 9: '08:01:84 L2 arrive 5' })),
  B('floor written ERR when a lift leaves and when it arrives', lWith({ 8: '08:01:00 L2 go 0 ERR 640', 9: '08:01:24 L2 arrive ERR' })),
  B('go line that stops after the first floor', lWith({ 8: '08:01:00 L2 go 0' })),
  B('last line cut off mid-way, the trip has no arrival', hl(...LGOOD.slice(0, 9)) + '08:01:2'),
  B('a lift leaves from a floor where it is not standing', lWith({ 6: '08:00:05 L1 go 3 2 160' })),
  B('a lift arrives at another floor than it left for', lWith({ 7: '08:00:19 L1 arrive 3' })),
  B('a load above the limit of the lift', lWith({ 2: '07:58:10 L1 go 0 5 730' })),
  B('a lift leaves again before it has arrived', lWith({ 9: '08:01:24 L2 arrive 7' }).replace('08:01:24', '08:01:15 L2 go 5 7 90\n08:01:24')),
  B('trips of a lift that has no ready line', lIns(5, '07:59:40 L3 go 6 1 220', '07:59:58 L3 arrive 1')),
];

function fill(id, list, hidden) {
  return list.map((c) => {
    const chk = Array.isArray(c) ? { args: c } : typeof c === 'string' ? { args: [], stdin: c } : { args: c.args ?? [], ...(c.stdin !== undefined ? { stdin: c.stdin } : {}) };
    const res = runOne(`${REFS}/${id}.py`, chk);
    if (c.bad) {
      if (!isLoud(res)) throw new Error(`${id} [${c.trap}]: py ref is not loud: ${JSON.stringify(res)}`);
      return { ...chk, trap: c.trap, bad: true };
    }
    if (res.code !== 0) throw new Error(`${id} [${c.trap ?? 'visible'}]: py ref failed on a happy check: ${res.stderr}`);
    const r = { ...chk, expect: res.stdout.replace(/\n+$/, '') };
    if (hidden) r.trap = c.trap;
    return r;
  });
}
const tasks = [
  { id: 'grain-silos', name: 'Tonnes in, out and held per farm, total held and highest silo level from a CSV export', arena: 'csv', spec: siloSpec, input: 'standard input', checks: fill('grain-silos', siloChecks), hidden: fill('grain-silos', siloHidden, true) },
  { id: 'river-basins', name: 'Rivers and kilometres per basin and the longest way to the sea from a JSON export', arena: 'json', spec: riverSpec, input: 'its first command-line argument', checks: fill('river-basins', riverChecks), hidden: fill('river-basins', riverHidden, true) },
  { id: 'lift-log', name: 'Trips, floors, seconds and spare kilograms per lift, busiest floor and longest trip from a lift log', arena: 'text', spec: liftSpec, input: 'standard input', checks: fill('lift-log', liftChecks), hidden: fill('lift-log', liftHidden, true) },
];
// The example in the ticket was worked out by hand: its output must be what the first visible check expects.
for (const t of tasks) if (!t.spec.endsWith(`prints\n${t.checks[0].expect}`) || !t.spec.includes((t.checks[0].stdin ?? t.checks[0].args[0]).trimEnd())) throw new Error(`${t.id}: the ticket's example and visible check 1 differ`);
const body = `// GENERATED by gen.mjs. Bad-data held-out set 9; happy expects from refs/<id>.py, cross-checked against
// refs/<id>.ts and refs/<id>.vow by verify.mjs. Checks with bad: true have no expect. Do not hand-edit.\n` +
  `export const BAD_TASKS = ${JSON.stringify(tasks, null, 2)};\n`;
writeFileSync(new URL('./tasks.js', import.meta.url).pathname, body);
for (const t of tasks) console.log(`${t.id.padEnd(17)} visible ${t.checks.length}  hidden happy ${t.hidden.filter((c) => !c.bad).length}  hidden bad ${t.hidden.filter((c) => c.bad).length}`);
