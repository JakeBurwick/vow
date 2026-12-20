// Bad-data bench, held-out set 8 (2026-12-17): three fresh happy-path-only tickets, built the same
// way as bench/turf/bad through bad7. The traps are a mix of mistakes a real export has, half format
// problems and half well-formed data that breaks a rule the ticket states as a plain fact; no one kind
// is the centre. Expected outputs come from refs/<id>.py; verify.mjs cross-checks refs/<id>.ts and .vow
// and proves all three refs are loud on every bad check.
//   node bench/turf/bad8/gen.mjs   -> writes tasks.js
import { writeFileSync } from 'node:fs';
import { runOne, isLoud } from '../bad/lib.mjs';
const REFS = new URL('./refs', import.meta.url).pathname;
const H = (trap, stdin) => ({ stdin, trap });
const B = (trap, stdin) => ({ stdin, trap, bad: true });

// ---------- referendum-count (CSV, Python's turf) ----------
const refSpec = `Referendum count.

Standard input is a CSV export from another system. The first line is the header \`station,district,registered,yes,no,blank,ballots\`. Every other line is one polling station, listed once: the station's id (its district's code, a hyphen and a number, like NW-14), the district's code, and five whole numbers, 0 or more: the voters registered at the station, its yes votes, its no votes, its blank ballots and all the ballots cast there. Every ballot is a yes, a no or a blank, so those three add up to the station's ballots. Every station has at least one registered voter, and a voter casts at most one ballot, so a station never has more ballots than registered voters. No field contains a comma or a quote. Lines end with \\n.

Turnout is ballots divided by registered voters, printed as a percentage with one decimal, rounded half up (61.25 percent prints as 61.3).

Output:
- one line per district, in district order by Unicode code point: \`DISTRICT YES NO TURNOUT\`: the yes votes, the no votes and the turnout of all its stations together;
- then \`result YES NO BLANK\`: the yes votes, no votes and blank ballots of all stations;
- then \`highest STATION TURNOUT\`: the station with the highest turnout, compared before rounding (if several share it, the first of them by station id in Unicode code point order).

Example: standard input
station,district,registered,yes,no,blank,ballots
N-01,N,800,310,204,6,520
S-01,S,512,120,198,2,320
N-02,N,640,250,141,3,394
prints
N 560 345 63.5
S 120 198 62.5
result 680 543 11
highest N-01 65.0`;

const RHDR = 'station,district,registered,yes,no,blank,ballots\n';
const poll = (...rows) => RHDR + rows.map((r) => r + '\n').join('');
const RGOOD = ['N-01,N,800,310,204,6,520', 'S-01,S,512,120,198,2,320', 'N-02,N,640,250,141,3,394'];
const rWith = (i, row) => poll(...RGOOD.map((r, j) => (j === i ? row : r)));
const refChecks = [
  poll(...RGOOD),
  poll('KV-7,KV,950,401,300,12,713'),
  poll('W-2,W,300,100,80,0,180', 'E-1,E,420,90,200,5,295', 'W-1,W,510,222,111,9,342', 'E-2,E,380,150,60,4,214'),
];
const refHidden = [
  H('single station, everyone voted', poll('A-1,A,37,20,16,1,37')),
  H('district order by code point', poll('b-1,b,100,10,20,0,30', 'B-1,B,100,11,20,0,31', 'AB-1,AB,100,12,20,0,32', 'Ö-1,Ö,100,13,20,0,33', 'A-1,A,100,14,20,0,34', 'Z-1,Z,100,15,20,0,35')),
  H('turnout exactly on a half (6.25, 31.25, 18.75 percent)', poll('C-1,C,16,1,0,0,1', 'D-1,D,16,2,3,0,5', 'E-1,E,32,4,1,1,6')),
  H('a station with no ballots, a district whose turnout is 0.0', poll('F-1,F,12,0,0,0,0', 'G-1,G,9,1,2,0,3', 'G-2,G,11,0,0,0,0')),
  H('highest decided before rounding (66.67 and 66.70 both print 66.7)', poll('H-1,H,3,1,1,0,2', 'H-2,H,1000,400,260,7,667')),
  H('highest tie broken by code point, equal shares of different sizes', poll('M-9,M,50,20,5,0,25', 'M-10,M,4,1,1,0,2', 'm-1,m,10,5,0,0,5', 'M-2,M,8,3,0,0,3')),
  H('non-ASCII district codes, no final newline', RHDR + 'Å-3,Å,700,300,122,4,426\n京-12,京,15000,6001,5200,99,11300\nÅ-11,Å,650,199,210,0,409'),
  H('all ballots blank, as many ballots as voters', poll('P-1,P,25,0,0,25,25', 'P-2,P,60,10,10,10,30')),
  H('large counts, station numbers with leading zeros, turnout under one percent', poll('Q-001,Q,1204377,401122,398450,10233,809805', 'Q-010,Q,998001,300,200,10,510', 'R-100,R,1000,3,1,0,4')),
  B('registered voters printed as ##### (column too narrow)', rWith(1, 'S-01,S,#####,120,198,2,320')),
  B('row cut off after 4 fields', rWith(1, 'S-01,S,512,120')),
  B('district empty', rWith(1, 'S-01,,512,120,198,2,320')),
  B('no registered column in the export', 'station,district,yes,no,blank,ballots\nN-01,N,310,204,6,520\nS-01,S,120,198,2,320\nN-02,N,250,141,3,394\n'),
  B('header only, no highest turnout', RHDR),
  B('yes, no and blank do not add up to the ballots', rWith(1, 'S-01,S,512,120,189,2,320')),
  B('more ballots than registered voters', rWith(1, 'S-01,S,312,120,198,2,320')),
  B('a station listed twice with different counts', poll(...RGOOD, 'N-01,N,800,301,204,6,511')),
  B('station id of one district, district code of another', rWith(2, 'N-02,S,640,250,141,3,394')),
  B('a negative count (the sum still adds up)', rWith(2, 'N-02,N,640,250,-12,3,241')),
];

// ---------- theatre-seats (JSON, TypeScript's turf) ----------
const seatSpec = `Theatre seats.

Arg 1 is a JSON object exported from another system: {"rows": [...], "fares": {...}, "bookings": [...]}. Each element of "rows" is an object with "row" (the row's name, a string) and "seats" (how many seats it has, a whole number); each row is listed once, and its seats are numbered from 1 up to that number. "fares" maps the name of each fare to its price per seat in whole cents. Each element of "bookings" is an object with "name" (who booked, a string), "row" (the name of one of the rows), "first" and "last" (the numbers of the first and last seat booked; the booking is for every seat from first to last, and first equals last for a single seat) and "fare" (the name of one of the fares, paid for every seat in the booking). A seat is sold only once.

Output:
- one line per row, in the order of "rows": \`ROW SOLD FREE\`: the number of its seats that are sold and the number that are not;
- then \`takings X.XX\`: the price of all seats sold, in whole units of 100 cents with exactly two decimals and no thousands separator;
- then \`largest NAME SEATS\`: the booking with the most seats (if several share it, the first of them by name in Unicode code point order).

Example: arg 1 = {"rows":[{"row":"B","seats":12},{"row":"A","seats":10}],"fares":{"full":2400,"child":1250},"bookings":[{"name":"Ola","row":"B","first":3,"last":6,"fare":"full"},{"name":"Mia","row":"A","first":1,"last":2,"fare":"child"},{"name":"Sam","row":"B","first":7,"last":8,"fare":"full"}]} prints
B 6 6
A 2 8
takings 169.00
largest Ola 4`;

const row = (name, seats) => ({ row: name, seats });
const bk = (name, r, first, last, fare) => ({ name, row: r, first, last, fare });
const S = (rows, fares, ...bookings) => JSON.stringify({ rows, fares, bookings });
const SROWS = [row('B', 12), row('A', 10)], SFARES = { full: 2400, child: 1250 };
const SEX = [bk('Ola', 'B', 3, 6, 'full'), bk('Mia', 'A', 1, 2, 'child'), bk('Sam', 'B', 7, 8, 'full')];
const seatChecks = [
  [S(SROWS, SFARES, ...SEX)],
  [S([row('Box', 4)], { gala: 9950 }, bk('Lee', 'Box', 2, 3, 'gala'))],
  [S([row('A', 8), row('B', 8), row('C', 14)], { full: 1800, student: 995 }, bk('Ada', 'C', 1, 5, 'student'), bk('Raj', 'A', 4, 4, 'full'), bk('Kim', 'C', 9, 11, 'full'), bk('Tom', 'A', 5, 7, 'student'))],
];
const SH = (trap, a) => ({ args: [a], trap });
const SB = (trap, a) => ({ args: [a], trap, bad: true });
const sWith = (i, b) => S(SROWS, SFARES, ...SEX.map((x, j) => (j === i ? b : x)));
const seatHidden = [
  SH('one seat in a row of one', S([row('Solo', 1)], { full: 100 }, bk('Pat', 'Solo', 1, 1, 'full'))),
  SH('rows kept in list order with number-like names, rows with nothing sold', S([row('10', 6), row('2', 5), row('1', 4)], { full: 1500 }, bk('Uma', '2', 1, 2, 'full'))),
  SH('a full row sold in touching bookings, listed out of seat order', S([row('D', 9)], { full: 2000, late: 1000 }, bk('c', 'D', 8, 9, 'late'), bk('a', 'D', 1, 4, 'full'), bk('b', 'D', 5, 7, 'full'))),
  SH('same seat numbers in different rows', S([row('E', 5), row('F', 5)], { full: 1111 }, bk('Ivy', 'E', 2, 4, 'full'), bk('Noa', 'F', 2, 4, 'full'), bk('Ari', 'F', 5, 5, 'full'))),
  SH('a free fare and an unused one, takings zero', S([row('G', 20)], { press: 0, full: 3000 }, bk('Gus', 'G', 11, 13, 'press'))),
  SH('takings of a few cents', S([row('H', 3)], { token: 3 }, bk('Hal', 'H', 2, 3, 'token'))),
  SH('largest tie broken by code point, one name on two bookings', S([row('J', 30)], { full: 1250 }, bk('bo', 'J', 1, 3, 'full'), bk('Bo', 'J', 4, 6, 'full'), bk('Åsa', 'J', 7, 9, 'full'), bk('Al', 'J', 10, 11, 'full'), bk('Al', 'J', 12, 13, 'full'))),
  SH('whitespace and key order', '{\n  "bookings": [\n    {"fare": "std", "last": 12, "first": 10, "row": "K", "name": "Eve"},\n    {"row": "K", "name": "Dan", "first": 1, "fare": "std", "last": 1}\n  ],\n  "fares": { "std": 1005 },\n  "rows": [ {"seats": 12, "row": "K"}, {"seats": 2, "row": "Kb"} ]\n}'),
  SH('non-ASCII names, rows and fares, a name with a space, takings over a thousand', S([row('Balkong Ø', 40), row('一', 25)], { '学生': 2205, 'Ordinær': 7990 }, bk('王芳', '一', 1, 25, '学生'), bk('Søren Å', 'Balkong Ø', 12, 40, 'Ordinær'))),
  SB('invalid JSON (cut off)', S(SROWS, SFARES, ...SEX).slice(0, -30)),
  SB('a failure report instead of the export', JSON.stringify({ status: 'timeout', exported: 0, message: 'report job stopped after 30 s' })),
  SB('the price of a fare in use is null', S(SROWS, { full: 2400, child: null }, ...SEX)),
  SB('a booking with no first seat', sWith(1, { name: 'Mia', row: 'A', last: 2, fare: 'child' })),
  SB('number of seats in a row is an empty string', S([SROWS[0], row('A', '')], SFARES, ...SEX)),
  SB('a seat sold in two bookings', S(SROWS, SFARES, ...SEX, bk('Kit', 'B', 5, 5, 'child'))),
  SB('a booking runs past the end of its row', sWith(1, bk('Mia', 'A', 9, 11, 'child'))),
  SB('a booking of seat 0', sWith(1, bk('Mia', 'A', 0, 2, 'child'))),
  SB('a fare that is not in fares', sWith(2, bk('Sam', 'B', 7, 8, 'senior'))),
  SB('a row listed twice with different numbers of seats', S([...SROWS, row('B', 14)], SFARES, ...SEX)),
];

// ---------- bus-runs (text, both turfs) ----------
const busSpec = `Bus runs.

Standard input is one day's log exported from another system, one event per line, like
07:05 R7 stop Mill 12 0
The fields are separated by single spaces: the time (HH:MM, 24-hour clock), the run's id, and the event, which is one of
- \`start CAPACITY\`: the run begins, with an empty bus that has room for CAPACITY passengers (a whole number, at least 1);
- \`stop NAME ON OFF\`: the bus calls at the stop NAME, where ON passengers get on and OFF passengers get off (whole numbers, 0 or more);
- \`end\`: the run is over.
Run ids and stop names have no spaces. Lines are in time order (several lines can share a time) and end with \\n.

Every run starts once and ends once, and all its stops are between its start and its end. Several runs can be under way at the same time. A run calls at a stop at most once. At a stop passengers get off before others get on, so only passengers who were already aboard get off. A bus never has more passengers aboard than it has room for, and it is empty again when its run ends.

A run's peak is the highest number of passengers aboard when it leaves a stop (0 if it has no stops).

Output:
- one line per run, in run order by Unicode code point: \`RUN MINUTES PASSENGERS PEAK\`: the minutes from its start to its end, the number of passengers who got on, and its peak;
- then \`busiest STOP N\`: the stop where the most passengers got on or off, over all runs, with that number (if several share it, the first of them by name in Unicode code point order);
- then \`fullest RUN PERCENT\`: the run whose peak is the highest percentage of its capacity, with that percentage rounded down to a whole number (if several share the rounded percentage, the first of them by run id in Unicode code point order).

Example: standard input
07:00 R7 start 40
07:05 R7 stop Mill 12 0
07:10 R9 start 30
07:12 R9 stop Harbour 9 0
07:16 R7 stop Church 8 5
07:25 R9 stop Mill 6 4
07:30 R7 stop Harbour 0 15
07:31 R7 end
07:40 R9 stop Depot 0 11
07:45 R9 end
prints
R7 31 20 15
R9 35 15 11
busiest Harbour 24
fullest R7 37`;

const hl = (...rows) => rows.map((r) => r + '\n').join('');
const BGOOD = ['07:00 R7 start 40', '07:05 R7 stop Mill 12 0', '07:10 R9 start 30', '07:12 R9 stop Harbour 9 0', '07:16 R7 stop Church 8 5', '07:25 R9 stop Mill 6 4', '07:30 R7 stop Harbour 0 15', '07:31 R7 end', '07:40 R9 stop Depot 0 11', '07:45 R9 end'];
// The example with some lines replaced: { index: line }.
const bWith = (changes) => hl(...BGOOD.map((r, j) => changes[j] ?? r));
const bIns = (i, ...extra) => hl(...BGOOD.slice(0, i + 1), ...extra, ...BGOOD.slice(i + 1));
const busChecks = [
  hl(...BGOOD),
  hl('12:00 X1 start 20', '12:04 X1 stop Square 7 0', '12:15 X1 stop Museum 0 7', '12:15 X1 end'),
  hl('08:50 C2 start 50', '08:55 C2 stop Elm 20 0', '09:05 C2 stop Oak 10 12', '09:10 C1 start 16', '09:12 C1 stop Oak 8 0', '09:20 C2 stop Ash 0 18', '09:21 C2 end', '09:30 C1 stop Elm 0 8', '09:33 C1 end'),
];
const busHidden = [
  H('two passengers, start and end in the same minute', hl('10:00 A start 8', '10:00 A stop P 2 0', '10:00 A stop Q 0 2', '10:00 A end')),
  H('run order by code point, a run with no stops', hl('06:00 r1 start 10', '06:00 R10 start 10', '06:00 R2 start 10', '06:00 Ö1 start 10', '06:05 R2 stop Gate 3 0', '06:09 R2 stop Yard 0 3', '06:10 R2 end', '06:11 R10 end', '06:12 Ö1 end', '06:13 r1 end')),
  H('exactly full, a full bus that empties and fills again at one stop', hl('07:00 F start 12', '07:02 F stop One 12 0', '07:09 F stop Two 12 12', '07:15 F stop Three 0 12', '07:16 F end')),
  H('29 of 100 is 29 percent', hl('15:00 G start 100', '15:10 G stop Pier 29 0', '15:30 G stop Zoo 0 29', '15:31 G end')),
  H('percentage rounded down, tie on the rounded value', hl('09:00 T9 start 30', '09:00 T10 start 40', '09:01 T9 stop Pond 20 0', '09:02 T10 stop Lake 26 0', '09:03 T11 start 3', '09:04 T11 stop Hill 2 0', '09:10 T9 stop Lake 0 20', '09:11 T10 stop Pond 0 26', '09:12 T11 stop Pond 0 2', '09:20 T9 end', '09:20 T10 end', '09:20 T11 end')),
  H('busiest tie broken by code point, a stop where nobody moves', hl('11:00 K start 25', '11:01 K stop oak 5 0', '11:02 K stop Oak 5 0', '11:03 K stop Fen 0 0', '11:04 K stop Élan 0 5', '11:05 K stop Pine 0 5', '11:06 K end')),
  H('non-ASCII run ids and stops, no final newline', hl('13:00 Ø-1 start 45', '13:05 Ø-1 stop Rådhuset 14 0', '13:06 線2 start 60', '13:08 線2 stop 駅前 31 0', '13:20 Ø-1 stop Havn 3 9', '13:30 Ø-1 stop Skogen 0 8', '13:31 Ø-1 end', '13:40 線2 stop 病院 0 31', '13:41 線2 end').replace(/\n$/, '')),
  H('midnight to the last minute of the day, stops named like events and numbers', hl('00:00 N1 start 18', '00:30 N1 stop end 4 0', '09:08 N1 stop 42 1 2', '23:50 N1 stop start 0 3', '23:59 N1 end')),
  H('many passengers on a small bus, a run of its own after another ends', hl('16:00 M1 start 10', '16:01 M1 stop a 10 0', '16:05 M1 stop b 10 10', '16:09 M1 stop c 9 10', '16:12 M1 stop d 0 9', '16:13 M1 end', '16:13 M2 start 90', '16:20 M2 stop b 25 0', '16:40 M2 stop e 0 25', '16:41 M2 end')),
  B('capacity written n/a', bWith({ 2: '07:10 R9 start n/a' })),
  B('impossible time 07:72 on the end of a run', bWith({ 7: '07:72 R7 end' })),
  B('stop line with no stop name', bWith({ 5: '07:25 R9 stop 6 4' })),
  B('both passenger counts are ERR', bWith({ 5: '07:25 R9 stop Mill ERR ERR' })),
  B('last line cut off mid-way, the run has no end', hl(...BGOOD.slice(0, 9)) + '07:4'),
  B('more passengers get off than are aboard', bWith({ 5: '07:25 R9 stop Mill 0 14', 8: '07:40 R9 stop Depot 5 0' })),
  B('more passengers aboard than the bus has room for', bWith({ 3: '07:12 R9 stop Harbour 29 0', 8: '07:40 R9 stop Depot 0 31' })),
  B('a run ends with passengers still aboard', bWith({ 6: '07:30 R7 stop Harbour 0 12' })),
  B('a stop on a run that never started', bIns(4, '07:20 R17 stop Church 4 4')),
  B('a run calls at the same stop twice', bIns(4, '07:20 R7 stop Church 2 2')),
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
  { id: 'referendum-count', name: 'Yes, no and turnout per district, overall result and highest turnout from a CSV export', arena: 'csv', spec: refSpec, input: 'standard input', checks: fill('referendum-count', refChecks), hidden: fill('referendum-count', refHidden, true) },
  { id: 'theatre-seats', name: 'Sold and free seats per row, takings and largest booking from a JSON export', arena: 'json', spec: seatSpec, input: 'its first command-line argument', checks: fill('theatre-seats', seatChecks), hidden: fill('theatre-seats', seatHidden, true) },
  { id: 'bus-runs', name: 'Minutes, passengers and peak per run, busiest stop and fullest run from a bus log', arena: 'text', spec: busSpec, input: 'standard input', checks: fill('bus-runs', busChecks), hidden: fill('bus-runs', busHidden, true) },
];
const body = `// GENERATED by gen.mjs. Bad-data held-out set 8; happy expects from refs/<id>.py, cross-checked against
// refs/<id>.ts and refs/<id>.vow by verify.mjs. Checks with bad: true have no expect. Do not hand-edit.\n` +
  `export const BAD_TASKS = ${JSON.stringify(tasks, null, 2)};\n`;
writeFileSync(new URL('./tasks.js', import.meta.url).pathname, body);
for (const t of tasks) console.log(`${t.id.padEnd(17)} visible ${t.checks.length}  hidden happy ${t.hidden.filter((c) => !c.bad).length}  hidden bad ${t.hidden.filter((c) => c.bad).length}`);
