// Bad-data bench, held-out set 7 (2026-12-11): three fresh happy-path-only tickets, built the same
// way as bench/turf/bad through bad6. The logic traps centre on dates and times that span days: records
// with a start and an end on different days, where well-formed data breaks a rule the ticket states as
// a plain fact. Expected outputs come from refs/<id>.py; verify.mjs cross-checks refs/<id>.ts and .vow
// and proves all three refs are loud on every bad check.
//   node bench/turf/bad7/gen.mjs   -> writes tasks.js
import { writeFileSync } from 'node:fs';
import { runOne, isLoud } from '../bad/lib.mjs';
const REFS = new URL('./refs', import.meta.url).pathname;
const H = (trap, stdin) => ({ stdin, trap });
const B = (trap, stdin) => ({ stdin, trap, bad: true });

// ---------- car-rentals (CSV, Python's turf) ----------
const carSpec = `Car rentals.

Standard input is a CSV export from another system. The first line is the header \`car,customer,picked_up,returned,km_out,km_in\`. Every other line is one rental: the car's registration (like EL-12345), the customer's name, the day the car was picked up and the day it was returned (both YYYY-MM-DD), and the car's odometer reading in whole kilometres when it was picked up and when it was returned. A car is returned on a later day than it is picked up. A car is rented to one customer at a time, though it can be picked up again on the day its previous rental returned it. A car's odometer only counts up: its reading when returned is at least its reading when picked up, and its next rental picks it up at that reading or higher. No field contains a comma or a quote. Lines end with \\n.

A rental's days are its return day minus its pickup day, and its kilometres are its km_in minus its km_out.

Output:
- one line per car, in car order by Unicode code point: \`CAR RENTALS DAYS KM\`: its number of rentals, their total days and their total kilometres;
- then \`total DAYS KM\`: the days and kilometres of all rentals;
- then \`longest CUSTOMER DAYS\`: the rental with the most days (if several share them, the first of them by customer name in Unicode code point order).

Example: standard input
car,customer,picked_up,returned,km_out,km_in
EL-12345,Hansen,2026-03-02,2026-03-05,40120,40480
AB-777,Okoro,2026-03-03,2026-03-04,8800,8950
EL-12345,Lind,2026-03-05,2026-03-09,40480,41100
prints
AB-777 1 1 150
EL-12345 2 7 980
total 8 1130
longest Lind 4`;

const CHDR = 'car,customer,picked_up,returned,km_out,km_in\n';
const car = (...rows) => CHDR + rows.map((r) => r + '\n').join('');
const CGOOD = ['EL-12345,Hansen,2026-03-02,2026-03-05,40120,40480', 'AB-777,Okoro,2026-03-03,2026-03-04,8800,8950', 'EL-12345,Lind,2026-03-05,2026-03-09,40480,41100'];
const cWith = (row) => car(CGOOD[0], row, CGOOD[2]);
const carChecks = [
  car(...CGOOD),
  car('ZX-1,Ng,2026-07-10,2026-07-24,1200,2950'),
  car('B-2,Ito,2026-05-01,2026-05-03,500,700', 'A-1,Moe,2026-05-02,2026-05-09,1000,1600', 'B-2,Kai,2026-05-03,2026-05-10,700,1250', 'A-1,Ito,2026-05-12,2026-05-13,1650,1700'),
];
const carHidden = [
  H('single one-day rental, car not driven', car('Solo-1,Pat,2026-06-01,2026-06-02,500,500')),
  H('car order by code point', car('ab-1,Uma,2026-06-01,2026-06-03,10,20', 'AB-1,Uma,2026-06-01,2026-06-02,10,30', 'AB-10,Uma,2026-06-01,2026-06-04,10,40', 'AB-2,Uma,2026-06-01,2026-06-05,10,50', 'Ö-9,Uma,2026-06-01,2026-06-06,10,60', 'Z-1,Uma,2026-06-01,2026-06-07,10,70')),
  H('across a leap day and month ends', car('L-1,Noa,2028-02-27,2028-03-01,100,400', 'L-2,Ari,2026-02-27,2026-03-01,100,300', 'L-3,Ivy,2026-04-30,2026-05-01,7,9')),
  H('across a year boundary, picked up on the day it was returned', car('Y-1,Eli,2026-12-30,2027-01-02,5000,5300', 'Y-1,Ora,2027-01-02,2027-01-05,5300,5420')),
  H('same days on another car, picked up above the last reading', car('M-1,Al,2026-03-02,2026-03-04,100,200', 'M-1,Bo,2026-03-04,2026-03-06,250,300', 'M-2,Al,2026-03-02,2026-03-04,100,200')),
  H('longest tie broken by code point', car('C-1,anna,2026-08-01,2026-08-06,0,10', 'C-2,Anna,2026-08-01,2026-08-06,0,10', 'C-3,Émile,2026-08-01,2026-08-06,0,10', 'C-4,Zoe,2026-08-01,2026-08-05,0,10')),
  H('non-ASCII names, no final newline', CHDR + 'Ø-7,Søren,2026-03-02,2026-03-05,100,250\n京A-88,王芳,2026-03-01,2026-03-08,9000,9800\nØ-7,Zoë,2026-03-05,2026-03-06,260,300'),
  H('rentals of one car listed out of order', car('K-1,Ray,2026-04-20,2026-04-22,3000,3100', 'K-1,Sol,2026-04-01,2026-04-10,1000,2000', 'K-1,Tia,2026-04-10,2026-04-15,2000,2900')),
  H('a long rental across the March DST change, large readings', car('D-1,Kim,2026-03-01,2026-04-15,987654,1003210', 'D-2,Lee,2026-03-07,2026-03-09,5,15', 'D-3,Mo,2026-03-28,2026-03-30,5,15')),
  B('kilometres with a letter O for a zero (88O0)', cWith('AB-777,Okoro,2026-03-03,2026-03-04,88O0,8950')),
  B('impossible day 2026-02-29 (2026 is not a leap year)', cWith('AB-777,Okoro,2026-02-27,2026-02-29,8800,8950')),
  B('day written 03/02/2026 (2 March or 3 February)', cWith('AB-777,Okoro,03/02/2026,2026-03-04,8800,8950')),
  B('row with 5 fields (km_in missing)', cWith('AB-777,Okoro,2026-03-03,2026-03-04,8800')),
  B('header only, no longest rental', CHDR),
  B('returned before it was picked up', cWith('AB-777,Okoro,2026-03-09,2026-03-03,8800,8950')),
  B('two rentals of one car overlap', car(CGOOD[0], CGOOD[1], 'EL-12345,Lind,2026-03-04,2026-03-09,40480,41100')),
  B('a rental inside another rental of the same car, listed before it', car(CGOOD[0], 'EL-12345,Berg,2026-03-06,2026-03-07,41100,41150', CGOOD[1], CGOOD[2])),
  B('odometer lower when returned than when picked up', cWith('AB-777,Okoro,2026-03-03,2026-03-04,8950,8800')),
  B('odometer goes back between two rentals of one car', car(CGOOD[0], CGOOD[1], 'EL-12345,Lind,2026-03-05,2026-03-09,40300,41100')),
];

// ---------- van-hire (JSON, TypeScript's turf) ----------
const vanSpec = `Van hire.

Arg 1 is a JSON object exported from another system: {"vans": [...], "hires": [...]}. "vans" is an array of the vans' names (strings); each van is listed once. Each element of "hires" is an object with "van" (one of the names in "vans"), "customer" (the customer's name, a string) and three times as "YYYY-MM-DDTHH:MM" strings, all in UTC: "out" (when the van went out), "due" (when it was due back) and "back" (when it came back). A hire is due back after it goes out, and comes back after it goes out. A van is hired to one customer at a time: its next hire goes out at or after the time its previous hire came back.

A hire's time out runs from its out time to its back time. It is billed one day for every started 24 hours of its time out (24 hours is 1 day, 24 hours and 1 minute is 2 days). It is late if it came back after its due time.

Output:
- one line per van, in the order of "vans": \`VAN HIRES DAYS\`: its number of hires and their total billed days;
- then \`late N\`: the number of hires that came back late;
- then \`longest CUSTOMER H:MM\`: the hire with the longest time out, in hours and minutes (like 47:30, 5:05 or 130:00) (if several share it, the first of them by customer name in Unicode code point order).

Example: arg 1 = {"vans":["V2","V1"],"hires":[{"van":"V1","customer":"Ola","out":"2026-03-02T09:00","due":"2026-03-04T09:00","back":"2026-03-04T08:30"},{"van":"V2","customer":"Mia","out":"2026-03-02T14:00","due":"2026-03-03T14:00","back":"2026-03-03T16:15"},{"van":"V1","customer":"Sam","out":"2026-03-04T08:30","due":"2026-03-05T08:30","back":"2026-03-05T08:00"}]} prints
V2 1 2
V1 2 3
late 1
longest Ola 47:30`;

const hire = (van, customer, out, due, back) => ({ van, customer, out, due, back });
const V = (vans, ...hires) => JSON.stringify({ vans, hires });
const VVANS = ['V2', 'V1'];
const VEX = [hire('V1', 'Ola', '2026-03-02T09:00', '2026-03-04T09:00', '2026-03-04T08:30'), hire('V2', 'Mia', '2026-03-02T14:00', '2026-03-03T14:00', '2026-03-03T16:15'), hire('V1', 'Sam', '2026-03-04T08:30', '2026-03-05T08:30', '2026-03-05T08:00')];
const vanChecks = [
  [V(VVANS, ...VEX)],
  [V(['Rex'], hire('Rex', 'Jo', '2026-06-10T07:00', '2026-06-12T07:00', '2026-06-11T19:45'))],
  [V(['A', 'B', 'C'], hire('B', 'x', '2026-05-01T08:00', '2026-05-01T18:00', '2026-05-01T17:00'), hire('A', 'y', '2026-05-01T09:00', '2026-05-02T09:00', '2026-05-03T10:00'), hire('B', 'z', '2026-05-01T17:00', '2026-05-02T17:00', '2026-05-02T17:00'))],
];
const VH = (trap, a) => ({ args: [a], trap });
const VB = (trap, a) => ({ args: [a], trap, bad: true });
// The example with hire i replaced by raw JSON text.
const vWith = (i, raw) => '{"vans":["V2","V1"],"hires":[' + VEX.map((h, j) => (j === i ? raw : JSON.stringify(h))).join(',') + ']}';
const vanHidden = [
  VH('exactly 24 hours is one day, back at its due time is not late', V(['Solo'], hire('Solo', 'Pat', '2026-07-01T10:00', '2026-07-02T10:00', '2026-07-02T10:00'))),
  VH('vans kept in list order, vans with no hires', V(['Zed', 'Alf', 'Mid'], hire('Alf', 'a', '2026-05-04T09:00', '2026-05-05T09:00', '2026-05-04T09:45'))),
  VH('across the US and EU March DST changes (UTC, so no shift)', V(['US', 'EU'], hire('US', 'Cy', '2026-03-07T23:00', '2026-03-09T00:00', '2026-03-08T23:30'), hire('EU', 'Di', '2026-03-28T23:00', '2026-03-29T12:00', '2026-03-29T23:30'))),
  VH('across a leap day', V(['L'], hire('L', 'Noa', '2028-02-28T10:00', '2028-02-29T10:00', '2028-03-01T10:01'))),
  VH('across a year boundary', V(['Y'], hire('Y', 'Eli', '2026-12-31T20:00', '2027-01-01T00:00', '2027-01-01T04:00'), hire('Y', 'Ora', '2027-01-01T04:00', '2027-01-03T04:00', '2027-01-02T03:59'))),
  VH('next hire goes out the minute the previous came back, same times on another van', V(['P', 'Q'], hire('P', 'a', '2026-04-01T08:00', '2026-04-02T08:00', '2026-04-01T20:00'), hire('P', 'b', '2026-04-01T20:00', '2026-04-03T20:00', '2026-04-03T20:01'), hire('Q', 'c', '2026-04-01T08:00', '2026-04-02T08:00', '2026-04-01T20:00'))),
  VH('longest tie broken by code point, minutes under ten', V(['T'], hire('T', 'bo', '2026-09-01T08:00', '2026-09-01T18:00', '2026-09-01T13:05'), hire('T', 'Bo', '2026-09-01T13:05', '2026-09-01T20:00', '2026-09-01T18:10'), hire('T', 'Åsa', '2026-09-01T18:10', '2026-09-02T00:00', '2026-09-01T23:15'), hire('T', 'Ann', '2026-09-01T23:15', '2026-09-02T08:00', '2026-09-02T00:05'))),
  VH('whitespace and key order, hires listed out of order', '{\n  "hires": [\n    {"back": "2026-10-05T12:00", "due": "2026-10-04T12:00", "out": "2026-10-03T12:00", "customer": "Ivo", "van": "K2"},\n    {"customer": "Ada", "van": "K2", "out": "2026-10-01T09:00", "due": "2026-10-02T09:00", "back": "2026-10-02T09:00"}\n  ],\n  "vans": [ "K2", "K1" ]\n}'),
  VH('non-ASCII names, late by one minute, a hire of six weeks', V(['Ørn', '車-1'], hire('Ørn', 'Søren', '2026-01-05T08:00', '2026-02-16T08:00', '2026-02-16T08:01'), hire('車-1', '王芳', '2026-02-01T06:00', '2026-02-02T06:00', '2026-02-01T07:30'))),
  VB('no hires, there is no longest hire', V(VVANS)),
  VB('top level is an array, not an object', JSON.stringify(VEX)),
  VB('invalid JSON (cut off)', V(VVANS, ...VEX).slice(0, -20)),
  VB('impossible date 2026-02-29 (2026 is not a leap year)', vWith(1, '{"van":"V2","customer":"Mia","out":"2026-02-27T14:00","due":"2026-02-28T14:00","back":"2026-02-29T16:15"}')),
  VB('time as a number (Unix seconds or milliseconds), not a string', vWith(1, '{"van":"V2","customer":"Mia","out":1772460000,"due":"2026-03-03T14:00","back":"2026-03-03T16:15"}')),
  VB('comes back before it goes out, same day', vWith(2, '{"van":"V1","customer":"Sam","out":"2026-03-04T08:30","due":"2026-03-05T08:30","back":"2026-03-04T08:00"}')),
  VB('comes back days before it goes out', vWith(1, '{"van":"V2","customer":"Mia","out":"2026-03-05T14:00","due":"2026-03-06T14:00","back":"2026-03-03T16:15"}')),
  VB('due back before it goes out', vWith(1, '{"van":"V2","customer":"Mia","out":"2026-03-02T14:00","due":"2026-03-01T14:00","back":"2026-03-03T16:15"}')),
  VB('a van out on two hires at once', vWith(2, '{"van":"V1","customer":"Sam","out":"2026-03-03T12:00","due":"2026-03-05T08:30","back":"2026-03-05T08:00"}')),
  VB('hire of a van not in the vans list', vWith(1, '{"van":"V3","customer":"Mia","out":"2026-03-02T14:00","due":"2026-03-03T14:00","back":"2026-03-03T16:15"}')),
];

// ---------- library-loans (text, both turfs) ----------
const libSpec = `Library loans.

Standard input is a loan log exported from another system, one event per line, like
2026-03-02 B-17 borrowed maria
The fields are separated by single spaces: the day (YYYY-MM-DD), the book's id, and the event, which is \`borrowed MEMBER\`, \`renewed\` or \`returned\`. Book ids and member names have no spaces. Lines are in day order (several lines can share a day) and end with \\n.

Each book id is one copy, lent to one member at a time: a book is borrowed, then returned, and only then borrowed again, and it is renewed or returned only while it is out on loan. A loan is due 21 days after the day it was borrowed. While it is out and not yet overdue (up to and including its due day) it can be renewed any number of times; each renewal makes it due 21 days after the day of the renewal.

A returned loan's days are its return day minus its borrow day. It is late by the number of days from its due day to its return day, or 0 if it was returned on or before its due day.

Output:
- one line per member named in the log, in member order by Unicode code point: \`MEMBER LOANS LATE\`: the number of loans they returned and the total days late of those loans;
- then \`out N\`: the number of books still out on loan at the end of the log;
- then \`longest BOOK DAYS\`: the returned loan with the most days (if several share them, the first of them by book id in Unicode code point order).

Example: standard input
2026-03-02 B-17 borrowed maria
2026-03-02 B-40 borrowed jon
2026-03-10 B-9 borrowed maria
2026-03-20 B-17 renewed
2026-03-25 B-40 returned
2026-04-01 B-9 returned
2026-04-08 B-17 returned
2026-04-08 B-40 borrowed maria
prints
jon 1 2
maria 2 1
out 1
longest B-17 37`;

const hl = (...rows) => rows.map((r) => r + '\n').join('');
const LGOOD = ['2026-03-02 B-17 borrowed maria', '2026-03-02 B-40 borrowed jon', '2026-03-10 B-9 borrowed maria', '2026-03-20 B-17 renewed', '2026-03-25 B-40 returned', '2026-04-01 B-9 returned', '2026-04-08 B-17 returned', '2026-04-08 B-40 borrowed maria'];
const lWith = (i, line) => hl(...LGOOD.map((r, j) => (j === i ? line : r)));
const lIns = (i, ...extra) => hl(...LGOOD.slice(0, i + 1), ...extra, ...LGOOD.slice(i + 1));
const libChecks = [
  hl(...LGOOD),
  hl('2026-05-01 Q-1 borrowed zoe', '2026-05-30 Q-1 returned'),
  hl('2026-06-01 A borrowed lu', '2026-06-01 B borrowed max', '2026-06-10 C borrowed lu', '2026-06-15 A renewed', '2026-06-20 B returned', '2026-07-01 A renewed', '2026-07-30 A returned'),
];
const libHidden = [
  H('borrowed and returned the same day', hl('2026-06-01 S-1 borrowed kim', '2026-06-01 S-1 returned')),
  H('member order by code point, members with nothing returned', hl('2026-03-02 X1 borrowed bo', '2026-03-02 X2 borrowed Bo', '2026-03-02 X3 borrowed Ève', '2026-03-02 X4 borrowed zed', '2026-03-02 X5 borrowed Zed', '2026-03-05 X4 returned')),
  H('renewed on its due day and again later, then returned late', hl('2026-01-05 R-1 borrowed amy', '2026-01-26 R-1 renewed', '2026-02-10 R-1 renewed', '2026-03-10 R-1 returned')),
  H('returned on its due day is not late, a day after is', hl('2026-05-01 D-1 borrowed raj', '2026-05-01 D-2 borrowed raj', '2026-05-22 D-1 returned', '2026-05-23 D-2 returned')),
  H('due on a leap day', hl('2028-02-08 L-1 borrowed noa', '2028-02-08 L-2 borrowed noa', '2028-02-29 L-1 returned', '2028-03-01 L-2 returned')),
  H('across a year boundary', hl('2026-12-20 Y-1 borrowed eli', '2026-12-28 Y-2 borrowed ora', '2027-01-08 Y-2 renewed', '2027-01-15 Y-1 returned', '2027-02-01 Y-2 returned')),
  H('borrowed again the day it was returned, longest tie by book id code point', hl('2026-04-01 T-9 borrowed a', '2026-04-01 T-10 borrowed b', '2026-04-01 t-1 borrowed a', '2026-04-11 T-9 returned', '2026-04-11 T-9 borrowed b', '2026-04-11 T-10 returned', '2026-04-11 t-1 returned', '2026-04-12 T-9 returned')),
  H('non-ASCII members and book ids, no final newline', hl('2026-03-02 Bok-Ä borrowed Jürgen', '2026-03-03 書-2 borrowed 王芳', '2026-03-30 書-2 returned', '2026-04-01 Bok-Ä returned').replace(/\n$/, '')),
  H('a long loan across the March DST change, many lines on one day', hl('2026-03-01 W borrowed pat', '2026-03-01 V borrowed pat', '2026-03-01 V returned', '2026-03-01 U borrowed ivo', '2026-04-20 W returned')),
  B('impossible date (2026-03-32)', lWith(5, '2026-03-32 B-9 returned')),
  B('borrowed with no member (3 fields)', lWith(1, '2026-03-02 B-40 borrowed')),
  B('last line cut off mid-way (no newline)', hl(...LGOOD.slice(0, 7)) + '2026-04-08 B-4'),
  B('no loan is returned, no longest loan', hl('2026-03-02 B-17 borrowed maria', '2026-03-20 B-17 renewed')),
  B('returned but never borrowed', lIns(4, '2026-03-28 B-55 returned')),
  B('borrowed while it is already out', lIns(2, '2026-03-12 B-17 borrowed jon')),
  B('returned twice', hl(...LGOOD, '2026-04-09 B-9 returned')),
  B('renewed after it was returned', lIns(5, '2026-04-03 B-9 renewed')),
  B('renewed when it was already overdue', lWith(3, '2026-03-24 B-17 renewed')),
  B('a line dated earlier than the line before it (returned before it was borrowed)', lWith(5, '2026-03-05 B-9 returned')),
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
  { id: 'car-rentals', name: 'Rentals, days and kilometres per car, totals and longest rental from a CSV export', arena: 'csv', spec: carSpec, input: 'standard input', checks: fill('car-rentals', carChecks), hidden: fill('car-rentals', carHidden, true) },
  { id: 'van-hire', name: 'Hires and billed days per van, late returns and longest hire from a JSON export', arena: 'json', spec: vanSpec, input: 'its first command-line argument', checks: fill('van-hire', vanChecks), hidden: fill('van-hire', vanHidden, true) },
  { id: 'library-loans', name: 'Loans returned and days late per member, books out and longest loan from a loan log', arena: 'text', spec: libSpec, input: 'standard input', checks: fill('library-loans', libChecks), hidden: fill('library-loans', libHidden, true) },
];
const body = `// GENERATED by gen.mjs. Bad-data held-out set 7; happy expects from refs/<id>.py, cross-checked against
// refs/<id>.ts and refs/<id>.vow by verify.mjs. Checks with bad: true have no expect. Do not hand-edit.\n` +
  `export const BAD_TASKS = ${JSON.stringify(tasks, null, 2)};\n`;
writeFileSync(new URL('./tasks.js', import.meta.url).pathname, body);
for (const t of tasks) console.log(`${t.id.padEnd(17)} visible ${t.checks.length}  hidden happy ${t.hidden.filter((c) => !c.bad).length}  hidden bad ${t.hidden.filter((c) => c.bad).length}`);
