// Bad-data bench, held-out set 11 (2026-12-25): three fresh happy-path-only tickets whose programs READ FILES.
// Each program gets two or three file paths as arguments, joins the files and prints a report with several
// sections. Per task the bad checks are 4 format traps in one file, 4 logic traps inside one file and 4
// cross-file traps. An expected output is written only when refs/<id>.py and refs/<id>.ts, written with
// different structures, print the same; the first visible check must also equal the example written out in the
// ticket. verify.mjs adds the Vow refs and proves all nine are loud on every bad check.
//   node bench/turf/bad11/gen.mjs   -> writes tasks.js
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

// The same check with every file missing its last line break.
const noFinal = (c) => ({ ...c, files: Object.fromEntries(Object.entries(c.files).map(([n, t]) => [n, cut(t)])) });

// ---------- fun-run (JSON, CSV and a text log) ----------
const race = (id, start, entered, ...points) => ({ race: id, start, metres: points.reduce((a, p) => a + p[1], 0), entered, points: points.map(([point, metres]) => ({ point, metres })) });
const RUNH = 'bib,race,name,club';
const run = (races, runners, reads, names = ['course.json', 'runners.csv', 'reads.txt'], end = reads.length) => ({
  files: { [names[0]]: typeof races === 'string' ? races : JSON.stringify({ races }) + '\n', [names[1]]: text(RUNH, ...runners), [names[2]]: text(...reads, `end ${end}`) }, args: names });
const K10 = race('10K', '09:00:00', 4, ['bridge', 2600], ['mill', 4100], ['finish', 3300]);
const K5 = race('5K', '09:30:00', 3, ['bridge', 2600], ['finish', 2400]);
const RN = ['12,10K,Ana Ruiz,Harriers', '15,10K,Tom Lind,Göta Löpare', '19,10K,Mei Sato,Harriers', '22,10K,Rob Hale,Tri Club', '31,5K,Eva Lind,Göta Löpare', '34,5K,Sam Okoro,Harriers', '36,5K,Joy Hale,Tri Club'];
const RD = ['09:11:05 12 bridge', '09:12:40 15 bridge', '09:13:55 19 bridge', '09:29:20 12 mill', '09:33:10 15 mill', '09:42:10 31 bridge', '09:43:02 12 finish', '09:43:30 34 bridge', '09:49:00 15 finish', '09:53:40 31 finish', '09:56:20 34 finish'];
const runEx = run([K10, K5], RN, RD);
const runSpec = `Fun run.

The program is given three file paths as command-line arguments, in this order: the course file, the runners file and the reads file, all exported from another system. They belong to one day of running races, and everybody takes part on foot. All times are written HH:MM:SS (24-hour clock).

The course file is a JSON object {"races": [...]}. Each element of "races" is an object with
- "race": the name of the race, a string without spaces. Each race is listed once;
- "start": the time at which all its runners start;
- "metres": the length of the race;
- "entered": how many runners are entered for it, which is the number of lines it has in the runners file (0 or more);
- "points": the points where the runners are timed, in the order in which they are passed: a list of at least one object with "point", the name of the point (a string without spaces, used once in a race), and "metres", the distance to it from the point before it (from the start for the first one). The last point is where the race ends, so these distances add up to the length of the race.
All numbers are whole, and all distances are at least 1. Races can share points.

The runners file is a CSV file with the header \`bib,race,name,club\`. Every other line is one runner: the number on the runner's bib (a whole number of at least 1, different for every runner), the race the runner is entered for, the runner's name and the runner's club. No field contains a comma or a quote.

The reads file is plain text. Every line but the last says when a runner passed a point, like
09:11:05 12 bridge
with the time, the bib and the point separated by single spaces. The lines are in time order (several lines can have the same time). The last line is \`end N\`, where N is the number of lines before it.

A runner is timed once at each point of the race the runner is entered for, in the order of the race and starting after the start of the race, until the runner reaches the last point or gives up on the way. A runner who gives up is timed at every point up to there and at none after it. A runner without any line did not start.

A leg is the way to a point from the point before it (from the start for the first point). The time of a runner who reached the last point is the time from the start of the race until then.

Output, in this order (the words never change, so it is \`1 entered\` and \`1 metres\` too):
- one line per race, in the order of the course file: \`race RACE N entered N started N finished\`: its runners, those with at least one line in the reads file, and those who reached the last point;
- then for each race, in the order of the course file, first one line per runner who reached the last point, the fastest first (the same time: the lower bib first): \`RACE PLACE NAME (CLUB) TIME PACE/km\`. The place is 1 more than the number of runners of the race who were faster, so runners with the same time share a place. TIME is written H:MM:SS, with no zero in front of the hours. PACE is the time divided by the length of the race in kilometres, in minutes and seconds written M:SS, rounded down to a whole second. After those, one line per point of the race, in order: \`leg RACE POINT BIB SECONDS\`: the runner with the fastest leg to that point (the same time: the lower bib) and how many seconds it took, or \`leg RACE POINT none\` if nobody was timed there;
- one line per runner who started and did not reach the last point, in the order of the runners file: \`stopped BIB NAME at POINT\`, with the last point where the runner was timed; or the one line \`stopped none\`;
- one line per club, in Unicode code point order: \`club CLUB N entered METRES metres\`: its runners, and the metres they covered together, each up to the last point where they were timed;
- \`reads N\`: the number of times a runner was timed.

${example(runEx.files, runEx.args, `race 10K 4 entered 3 started 2 finished
race 5K 3 entered 2 started 2 finished
10K 1 Ana Ruiz (Harriers) 0:43:02 4:18/km
10K 2 Tom Lind (Göta Löpare) 0:49:00 4:54/km
leg 10K bridge 12 665
leg 10K mill 12 1095
leg 10K finish 12 822
5K 1 Eva Lind (Göta Löpare) 0:23:40 4:44/km
5K 2 Sam Okoro (Harriers) 0:26:20 5:16/km
leg 5K bridge 31 730
leg 5K finish 31 690
stopped 19 Mei Sato at bridge
club Göta Löpare 2 entered 15000 metres
club Harriers 3 entered 17600 metres
club Tri Club 2 entered 0 metres
reads 11`)}`;
const runChecks = [
  runEx,
  run([race('mile', '18:00:00', 2, ['line', 1609])], ['7,mile,Kit,Track', '3,mile,Jo,Track'], ['18:05:12 7 line', '18:05:59 3 line'], ['mile.json', 'mile.csv', 'mile.txt']),
  run([race('Half', '08:00:00', 3, ['lake', 7000], ['farm', 8500], ['finish', 5597]), race('Kids', '09:15:00', 3, ['lake', 700], ['finish', 900])],
    ['201,Half,Per Dahl,Nord', '202,Half,Ida Vik,Sund', '203,Half,Leo Moe,Nord', '1,Kids,Pia Dahl,Nord', '2,Kids,Max Vik,Sund', '3,Kids,Una Moe,Nord'],
    ['08:31:10 202 lake', '08:33:45 201 lake', '08:35:02 203 lake', '09:11:40 202 farm', '09:15:30 203 farm', '09:18:05 2 lake', '09:18:20 1 lake', '09:19:01 3 lake', '09:22:14 1 finish', '09:22:14 2 finish', '09:37:58 202 finish', '09:44:09 203 finish']),
];
const runHidden = [
  H('one runner, one point, a race of 400 metres', run([race('lap', '00:00:00', 1, ['line', 400])], ['1,lap,A,B'], ['00:01:03 1 line'])),
  H('shared places, leg ties, bib 9 before bib 10', run([race('R', '10:00:00', 5, ['a', 1000], ['b', 1000])], ['10,R,Ten,x', '9,R,Nine,X', '100,R,Hundred,x', '2,R,Two,X', '33,R,Late,y'],
    ['10:04:00 100 a', '10:04:00 10 a', '10:04:10 9 a', '10:04:30 2 a', '10:05:00 33 a', '10:08:20 9 b', '10:08:20 10 b', '10:08:20 100 b', '10:08:25 2 b', '10:09:30 33 b'])),
  H('a race nobody entered and a race nobody started, no reads at all', run([race('open', '11:00:00', 0, ['gate', 800], ['finish', 800]), race('club', '12:00:00', 2, ['finish', 3000])], ['5,club,Al,Hill', '4,club,Bo,Dale'], [])),
  H('more than two hours over noon, a race that starts after the first one is over', run([race('30K', '09:45:00', 3, ['km10', 10000], ['km20', 10000], ['km30', 10000]), race('sprint', '13:00:00', 2, ['finish', 60])], ['88,30K,Gus Orr,Vale', '87,30K,Lin Orr,Vale', '86,30K,Ned Fox,Moor', '1,sprint,Ty Fox,Moor', '2,sprint,Cy Fox,Moor'],
    ['10:27:41 87 km10', '10:31:07 88 km10', '10:40:00 86 km10', '11:11:03 87 km20', '11:19:59 88 km20', '11:36:36 86 km20', '11:59:59 87 km30', '12:10:00 88 km30', '13:00:08 2 finish', '13:00:09 1 finish'])),
  H('shared points in another order, key order and spaces in the JSON, non-ASCII names, files in a folder, no final newline', noFinal(run('{\n  "races": [\n    {"points": [{"metres": 1200, "point": "Brücke"}, {"metres": 1900, "point": "木"}, {"point": "Ziel", "metres": 900}], "entered": 2, "metres": 4000, "start": "09:00:00", "race": "Lauf-A"},\n    {"race": "Lauf-B", "start": "09:00:00", "points": [{"point": "木", "metres": 1500}, {"point": "Brücke", "metres": 1900}, {"point": "Ziel", "metres": 700}], "entered": 2, "metres": 4100}\n  ]\n}',
    ['4,Lauf-A,Zoë Weiß,Öst', '3,Lauf-B,山田 花子,Zug', '2,Lauf-B,Émile,Öst', '1,Lauf-A,Ola,Åre'], ['09:05:00 4 Brücke', '09:05:30 1 Brücke', '09:06:10 3 木', '09:06:11 2 木', '09:13:20 1 木', '09:13:45 4 木', '09:14:50 3 Brücke', '09:17:20 1 Ziel', '09:18:10 4 Ziel', '09:18:12 3 Ziel'], ['tag1/k.json', 'tag1/l.csv', 'tag1/z.txt']))),
  H('runners who stop at every point and one who never starts, races and clubs named like numbers', run([race('10', '07:30:00', 5, ['1', 2000], ['2', 2000], ['3', 2000], ['4', 2000]), race('2', '07:30:00', 1, ['4', 3000])], ['500,10,E,9', '400,10,D,10', '300,10,C,9', '200,10,B,10', '100,10,A,end', '50,2,F,9'],
    ['07:38:00 500 1', '07:38:00 400 1', '07:38:01 300 1', '07:39:00 200 1', '07:41:30 50 4', '07:46:00 400 2', '07:46:30 300 2', '07:47:00 200 2', '07:54:59 300 3', '07:55:00 200 3', '08:03:30 200 4'])),

  B('format: two reads run together on one line', run([K10, K5], RN, [...RD.slice(0, 9), '09:53:40 31 finish 09:56:20 34 finish'])),
  B('format: a read time without its seconds', run([K10, K5], RN, swap(RD, { 8: '09:49 15 finish' }))),
  B('format: a spreadsheet error value where the club should be', run([K10, K5], swap(RN, { 3: '22,10K,Rob Hale,#N/A' }), RD)),
  B('format: a letter in a club name destroyed by a wrong encoding', run([K10, K5], swap(RN, { 4: '31,5K,Eva Lind,G\ufffdta Löpare' }), RD)),
  B('logic: a runner at the finish who was never at the point before it', run([K10, K5], RN, RD.filter((_, i) => i !== 4))),
  B('logic: fewer reads in the file than its end line says', run([K10, K5], RN, RD.slice(0, 10), undefined, 11)),
  B('logic: the distances of the points do not add up to the length of the race', run([{ ...K10, points: K10.points.map((p) => (p.point === 'mill' ? { ...p, metres: 1400 } : p)) }, K5], RN, RD)),
  B('logic: the clock was set back five minutes in the middle of the reads', run([K10, K5], RN, [...RD.slice(0, 7), '09:38:30 34 bridge', '09:44:00 15 finish', '09:48:40 31 finish', '09:51:20 34 finish'])),
  B('cross: a runner passes a point before the race of that runner started', run([K10, { ...K5, start: '09:43:00' }], RN, RD)),
  B('cross: a runner covers 4100 metres in 75 seconds', run([K10, K5], RN, after(RD, 2, '09:15:10 19 mill'))),
  B('cross: a 5K runner is timed at a point that is only on the 10K', run([K10, K5], RN, after(RD, 7, '09:47:30 31 mill'))),
  B('cross: the course file has more runners entered than the runners file', run([K10, K5], RN.filter((_, i) => i !== 6), RD)),
];

// ---------- flock-book (a CSV file and a text diary) ----------
const FH = 'tag,sex,born,mother,breed,status';
const flock = (animals, diary, names = ['flock.csv', 'diary.txt']) => ({ files: { [names[0]]: text(FH, ...animals), [names[1]]: text(...diary) }, args: names });
const F = ['23-01,ewe,2023-03-12,-,Texel,alive', '23-02,ewe,2023-04-02,-,Texel,alive', '23-05,ram,2023-03-20,-,Suffolk,alive', '24-03,ram,2024-02-05,-,Suffolk,sold', '24-07,ewe,2024-03-30,-,Suffolk,dead', '25-01,ewe,2025-03-08,23-01,Texel,alive', '25-02,ram,2025-03-08,23-01,Texel,sold',
  '26-01,ewe,2026-03-03,23-01,Texel,alive', '26-02,ram,2026-03-11,24-07,Suffolk,alive', '26-03,ewe,2026-03-11,24-07,Suffolk,alive'];
const D = ['2025-03-08 lambed 23-01 2', '2025-06-01 weighed 25-01 31.5', '2025-06-01 weighed 25-02 33.0', '2025-07-04 sold 24-03 95.00', '2025-08-20 treated 25-02 28', '2025-09-30 weighed 25-02 48.2', '2025-10-04 sold 25-02 142.50',
  '2026-03-03 lambed 23-01 1', '2026-03-11 lambed 24-07 2', '2026-03-15 died 24-07', '2026-05-02 weighed 26-01 19.4', '2026-05-02 weighed 26-02 17.8', '2026-06-13 weighed 26-01 30.1', '2026-06-13 weighed 26-02 29.0', '2026-06-13 weighed 23-01 78.5', '2026-06-20 treated 26-02 21'];
const flockEx = flock(F, D);
const flockSpec = `Flock book.

The program is given two file paths as command-line arguments, in this order: the flock file and the diary file of a sheep farm, both exported from another system. All dates are written YYYY-MM-DD.

The flock file is a CSV file with the header \`tag,sex,born,mother,breed,status\`. Every other line is one animal, listed once:
- tag: the number on its ear tag, two digits, a dash and at least two more digits, like 24-07;
- sex: \`ewe\` (female) or \`ram\` (male);
- born: the day it was born;
- mother: the tag of its mother, a ewe that has a line in the flock file too, or \`-\` if the animal was not born on this farm;
- breed: the name of its breed;
- status: \`alive\`, \`sold\` or \`dead\`, as it was after the last line of the diary.
There is at least one animal, and no field contains a comma or a quote.

The diary file is plain text with one event per line, in order of date (several lines can have the same date, and then they are in the order in which things happened). There is at least one line. The fields are separated by single spaces: the date, the event, the tag of the animal and, except for \`died\`, a value:
- \`2025-06-01 weighed 25-01 31.5\`: the animal's weight in kg, more than 0 and always with one decimal. An animal is weighed at most once a day;
- \`2025-08-20 treated 25-02 28\`: the animal got a medicine, and the value is its waiting time in days, a whole number of at least 1. The animal is not sold before that many days have passed: with 28 days from 2025-08-20 it can be sold from 2025-09-17 on. If it was treated more than once, all its waiting times have to be over;
- \`2025-03-08 lambed 23-01 2\`: the ewe gave birth that day, and the value is the number of its lambs, at least 1;
- \`2025-10-04 sold 25-02 142.50\`: the animal left the farm for this price in euros, more than 0 and with two decimals;
- \`2026-03-15 died 24-07\`: the animal died.
The diary goes back to the first day of the farm: every sale, death and birth on the farm is in it, and all lambs in it have a line in the flock file. An animal need not be in the diary at all.

The lambs a ewe has on one day are a litter. A ewe has at most one litter in a calendar year.

Output, in this order (weights in kg with one decimal, euros with two decimals and no thousands separator; the words never change, so it is \`1 litters\` and \`1 days\` too):
- \`flock N ewes N rams N sold N dead\`: the ewes and the rams that are alive, and the animals sold and dead;
- one line per breed, in Unicode code point order: \`breed BREED N alive N born here\`: its animals that are alive, and its animals (alive or not) that were born on this farm;
- one line per ewe that has had lambs, in the order of the flock file: \`ewe TAG N litters N lambs last DATE\`: its litters, all its lambs, and the day of its last litter;
- one line per animal that was weighed at least twice, in the order of the flock file: \`gain TAG FIRST to LAST GRAMS g/day\`: its first and its last weight, and the difference in grams divided by the days between them, rounded to the nearest whole gram (half goes up), with a minus sign in front if it lost weight;
- one line per animal sold, in the order of the diary: \`sold TAG PRICE at DAYS days\`: the price, and its age that day in days since it was born;
- \`heaviest TAG KG\`: of the animals that are alive, the one with the highest last weight, and that weight (if several share it, the first of them in the flock file), or \`heaviest none\` if none of them was ever weighed;
- one line per animal that is alive and still cannot be sold on the date of the last line of the diary, in the order of the flock file: \`wait TAG until DATE\`, with the first day on which it can be sold; or the one line \`wait none\`;
- \`income EUROS\`: all prices added up.

${example(flockEx.files, flockEx.args, `flock 5 ewes 2 rams 2 sold 1 dead
breed Suffolk 3 alive 2 born here
breed Texel 4 alive 3 born here
ewe 23-01 2 litters 3 lambs last 2026-03-03
ewe 24-07 1 litters 2 lambs last 2026-03-11
gain 25-02 33.0 to 48.2 126 g/day
gain 26-01 19.4 to 30.1 255 g/day
gain 26-02 17.8 to 29.0 267 g/day
sold 24-03 95.00 at 515 days
sold 25-02 142.50 at 210 days
heaviest 23-01 78.5
wait 26-02 until 2026-07-11
income 237.50`)}`;
const flockChecks = [
  flockEx,
  flock(['24-11,ewe,2024-04-01,-,Merino,alive', '24-12,ram,2024-04-09,-,Merino,sold'], ['2024-09-01 weighed 24-12 38.0', '2024-09-01 weighed 24-11 35.5', '2024-10-01 weighed 24-12 44.6', '2024-10-02 sold 24-12 101.00'], ['merino.csv', 'merino.txt']),
  flock(['21-04,ewe,2021-02-20,-,Dorper,alive', '21-09,ewe,2021-03-01,-,Cheviot,sold', '23-31,ewe,2023-03-17,21-04,Dorper,alive', '24-40,ram,2024-03-22,21-04,Dorper,alive', '24-41,ram,2024-03-22,21-04,Dorper,dead', '24-50,ewe,2024-04-05,21-09,Cheviot,alive'],
    ['2023-03-17 lambed 21-04 1', '2024-03-22 lambed 21-04 2', '2024-04-05 lambed 21-09 1', '2024-04-06 died 24-41', '2024-07-01 weighed 24-40 28.4', '2024-07-01 weighed 24-50 24.9', '2024-08-05 treated 21-09 14', '2024-08-19 sold 21-09 88.00', '2024-08-20 weighed 24-40 41.9', '2024-08-20 weighed 24-50 37.0', '2024-08-21 treated 24-50 7', '2024-08-21 treated 23-31 35']),
];
const flockHidden = [
  H('one animal and one line, nothing alive, nothing weighed, nothing sold', flock(['20-01,ram,2020-05-05,-,Texel,dead'], ['2026-01-09 died 20-01'])),
  H('sold on the first possible day, two waiting times that overlap, one that ends on the last date', flock(['25-10,ram,2025-01-01,-,A,sold', '25-11,ram,2025-01-01,-,A,alive', '25-12,ewe,2025-01-01,-,A,alive'],
    ['2025-05-01 treated 25-10 30', '2025-05-10 treated 25-10 5', '2025-05-20 treated 25-12 40', '2025-05-21 treated 25-11 10', '2025-05-25 treated 25-12 7', '2025-05-31 sold 25-10 120.05'])),
  H('litters of three in two years, a leap day, lambs that die or are sold, a ewe that dies on the day it lambs', flock(['22-01,ewe,2022-02-28,-,Lleyn,dead', '24-01,ewe,2024-02-29,22-01,Lleyn,alive', '24-02,ram,2024-02-29,22-01,Lleyn,sold', '24-03,ram,2024-02-29,22-01,Lleyn,dead', '25-01,ram,2025-01-20,22-01,Lleyn,alive', '25-02,ewe,2025-01-20,22-01,Lleyn,alive', '25-03,ewe,2025-01-20,22-01,Lleyn,alive'],
    ['2024-02-29 lambed 22-01 3', '2024-03-01 died 24-03', '2025-01-20 lambed 22-01 3', '2025-01-20 died 22-01', '2025-03-01 sold 24-02 99.99'])),
  H('weight lost, weight unchanged, three weighings, heaviest shared and heavier animals gone', flock(['19-77,ewe,2019-04-04,-,Romney,alive', '19-78,ewe,2019-04-04,-,Romney,alive', '19-79,ram,2019-04-04,-,Romney,sold', '19-80,ram,2019-04-04,-,Romney,alive'],
    ['2025-11-01 weighed 19-77 80.3', '2025-11-01 weighed 19-78 71.1', '2025-11-01 weighed 19-79 112.4', '2025-12-01 weighed 19-77 60.0', '2025-12-24 weighed 19-79 111.0', '2026-01-10 weighed 19-77 71.1', '2026-02-01 weighed 19-78 71.1', '2026-02-02 weighed 19-80 70.9', '2026-02-02 sold 19-79 1250.00'])),
  H('animals the diary never names, long tags, non-ASCII breeds, files in a folder, no final newline', noFinal(flock(['24-100,ewe,2024-03-01,-,Île-de-France,alive', '24-20,ram,2024-03-02,-,texel,alive', '24-1003,ram,2024-03-03,-,Åsen,alive', '24-99,ewe,2024-03-04,-,Texel Blue,alive'], ['2024-12-31 weighed 24-1003 55.0', '2025-01-01 weighed 24-1003 55.1'], ['farm/f.csv', 'farm/d.txt']))),
  H('many events on one day in the order they happened, prices that drift as binary fractions', flock(['26-04,ewe,2023-04-01,-,Mix,sold', '26-05,ram,2026-04-01,26-04,Mix,sold', '26-06,ewe,2026-04-01,26-04,Mix,sold', '26-07,ewe,2024-01-01,-,Mix,alive'],
    ['2026-03-31 weighed 26-04 90.0', '2026-04-01 lambed 26-04 2', '2026-04-01 weighed 26-04 81.5', '2026-04-01 weighed 26-05 4.4', '2026-04-01 weighed 26-06 4.1', '2026-04-02 weighed 26-05 4.6', '2026-04-02 sold 26-05 0.10', '2026-04-02 sold 26-06 0.20', '2026-04-02 sold 26-04 1100.10', '2026-04-02 treated 26-07 1'])),

  B('format: a birthday written 05/02/2024', flock(swap(F, { 3: '24-03,ram,05/02/2024,-,Suffolk,sold' }), D)),
  B('format: a weight that lost its decimal point', flock(F, swap(D, { 12: '2026-06-13 weighed 26-01 301' }))),
  B('format: a mother tag that a spreadsheet turned into a date', flock(swap(F, { 5: '25-01,ewe,2025-03-08,23-Jan,Texel,alive' }), D)),
  B('format: a question mark for the sex', flock(swap(F, { 9: '26-03,?,2026-03-11,24-07,Suffolk,alive' }), D)),
  B('logic: the mother of three lambs is a ram', flock(swap(F, { 0: '23-01,ram,2023-03-12,-,Texel,alive' }), D)),
  B('logic: a ewe has two litters 47 days apart', flock([...F, '26-04,ewe,2026-04-19,23-01,Texel,alive'], after(D, 9, '2026-04-19 lambed 23-01 1'))),
  B('logic: an animal is weighed months after it was sold', flock(F, after(D, 11, '2026-05-02 weighed 25-02 52.6'))),
  B('logic: an animal is sold during its waiting time', flock(F, swap(D, { 4: '2025-09-20 treated 25-02 28' }))),
  B('cross: a lamb is weighed 11 days before it was born', flock(F, after(D, 6, '2026-02-20 weighed 26-01 6.1'))),
  B('cross: the diary has two lambs in a litter, the flock file one', flock(F.filter((_, i) => i !== 9), D)),
  B('cross: an animal the diary sold is alive in the flock file', flock(swap(F, { 6: '25-02,ram,2025-03-08,23-01,Texel,alive' }), D)),
  B('cross: the heaviest animal weighed is not in the flock file', flock(F, after(D, 14, '2026-06-13 weighed 23-08 84.0'))),
];

// ---------- club-books (JSON and two CSV files) ----------
const JH = 'entry,date,account,debit,credit', SH = 'date,entry,amount,balance';
const acc = (account, kind, cents = 0) => ({ account, kind, cents });
const books = (accounts, journal, statement, names = ['accounts.json', 'journal.csv', 'statement.csv'], [from, to, bank] = ['2026-01-01', '2026-12-31', 'Bank']) => ({
  files: { [names[0]]: typeof accounts === 'string' ? accounts : JSON.stringify({ from, to, bank, accounts }) + '\n', [names[1]]: text(JH, ...journal), [names[2]]: text(SH, ...statement) }, args: names });
const A = [acc('Bank', 'asset', 125040), acc('Cash', 'asset', 8000), acc('Loan', 'liability', 50000), acc('Unpaid bills', 'liability'), acc('Reserves', 'equity', 83040), acc('Dues', 'income'), acc('Rent', 'expense'), acc('Kit', 'expense'), acc('Interest', 'expense')];
const J = ['1,2026-01-10,Bank,360.00,0.00', '1,2026-01-10,Dues,0.00,360.00', '2,2026-01-15,Rent,210.00,0.00', '2,2026-01-15,Bank,0.00,210.00', '3,2026-02-02,Kit,145.60,0.00', '3,2026-02-02,Unpaid bills,0.00,145.60', '4,2026-02-20,Unpaid bills,145.60,0.00', '4,2026-02-20,Bank,0.00,145.60',
  '5,2026-02-21,Cash,64.50,0.00', '5,2026-02-21,Dues,0.00,64.50', '6,2026-03-03,Loan,100.00,0.00', '6,2026-03-03,Interest,6.25,0.00', '6,2026-03-03,Bank,0.00,106.25', '7,2026-03-28,Bank,75.00,0.00', '7,2026-03-28,Dues,0.00,75.00'];
const ST = ['2026-01-12,1,360.00,1610.40', '2026-01-15,2,-210.00,1400.40', '2026-02-23,4,-145.60,1254.80', '2026-03-03,6,-106.25,1148.55'];
const booksEx = books(A, J, ST);
const booksSpec = `Club books.

The program is given three file paths as command-line arguments, in this order: the accounts file, the journal file and the statement file. They are the books of a small club for one financial year so far, exported from another system. All dates are written YYYY-MM-DD.

The accounts file is a JSON object with "from" and "to" (the first and the last day of the financial year), "bank" (the name of the account that stands for the club's bank account) and "accounts", a list of objects with
- "account": the name of the account, a string. Each account is listed once;
- "kind": \`asset\` (what the club has), \`liability\` (what it owes), \`equity\` (its reserves), \`income\` or \`expense\`;
- "cents": the balance of the account at the start of the year, a whole number of euro cents. It is 0 for income and expense accounts. The balances of all assets together equal those of all liabilities and equity together.
The bank account is an asset.

The journal file is a CSV file with the header \`entry,date,account,debit,credit\`. An entry is one thing that happened, booked on two or more lines that follow each other and have the same entry number and the same date. Entries are numbered 1, 2, 3 and so on, in the order of the file and without gaps. Their dates are days of the financial year, in no particular order. Each line names an account from the accounts file and has an amount in euros with two decimals as its debit or as its credit; the other one of the two is 0.00. The debits of an entry add up to the same amount as its credits. An entry has at most one line for the bank account. The journal has at least one entry.

A debit raises the balance of an asset or expense account and lowers that of any other account; a credit does the opposite. A debit on the bank account is money that comes in, a credit is money that goes out.

The statement file comes from the bank and is a CSV file with the header \`date,entry,amount,balance\`. Every other line is one movement on the club's bank account, in order of date: the day the bank handled it, the number of the journal entry it belongs to, the amount (with a minus sign if the money went out) and the balance of the bank account after it, both in euros with two decimals. The balance before the first line is the one the bank account has at the start of the year. A movement has the same amount as the bank line of its entry. The bank handles an entry once, on the date of the entry or later. Entries the bank has not handled yet are not in the statement, so it can have no lines but the header.

No CSV field contains a comma or a quote.

Output, in this order (all amounts in euros with exactly two decimals and no thousands separator, with a minus sign in front if below zero; the words never change, so it is \`1 entries\` and \`1 days\` too):
- one line per account, in the order of the accounts file: \`ACCOUNT KIND BALANCE\`, with its balance after all journal entries;
- \`income X expense Y result Z\`: the balances of all income accounts together, those of all expense accounts together, and the first minus the second;
- one line per month that has journal entries, the earliest first: \`month YYYY-MM N entries in X out Y\`: the entries dated in that month, and the money that came in and went out on the bank account in them (both without a sign);
- one line per entry with a bank line that the bank has not handled yet, in the order of the journal: \`waiting ENTRY DATE AMOUNT\`, with the date of the entry and the amount as the bank would write it (with a minus sign if the money goes out); or the one line \`waiting none\`;
- \`slowest ENTRY N days\`: of the entries the bank has handled, the one with the most days between its own date and the day the bank handled it (if several share it, the lowest entry number), or \`slowest none\`;
- \`most spent ACCOUNT BALANCE\`: the expense account with the highest balance (if several share it, the first of them by name in Unicode code point order), or \`most spent none\` if no expense account has a balance above 0;
- \`bank X books Y\`: the balance of the bank account after the last line of the statement (at the start of the year if there is none), and its balance after all journal entries.

${example(booksEx.files, booksEx.args, `Bank asset 1223.55
Cash asset 144.50
Loan liability 400.00
Unpaid bills liability 0.00
Reserves equity 830.40
Dues income 499.50
Rent expense 210.00
Kit expense 145.60
Interest expense 6.25
income 499.50 expense 361.85 result 137.65
month 2026-01 2 entries in 360.00 out 210.00
month 2026-02 3 entries in 0.00 out 145.60
month 2026-03 2 entries in 75.00 out 106.25
waiting 7 2026-03-28 75.00
slowest 4 3 days
most spent Rent 210.00
bank 1148.55 books 1223.55`)}`;
const booksChecks = [
  booksEx,
  books([acc('Bank', 'asset', 20000), acc('Reserves', 'equity', 20000), acc('Tickets', 'income'), acc('Hall', 'expense')], ['1,2026-05-04,Hall,80.00,0.00', '1,2026-05-04,Bank,0.00,80.00', '2,2026-05-09,Bank,212.50,0.00', '2,2026-05-09,Tickets,0.00,212.50'], ['2026-05-06,1,-80.00,120.00', '2026-05-11,2,212.50,332.50'], ['a.json', 'j.csv', 's.csv']),
  books([acc('Giro', 'asset', 90000), acc('Till', 'asset', 1500), acc('Capital', 'equity', 91500), acc('Fees', 'income'), acc('Bar', 'income'), acc('Drinks', 'expense'), acc('Prizes', 'expense')],
    ['1,2025-09-12,Giro,450.00,0.00', '1,2025-09-12,Fees,0.00,450.00', '2,2025-10-03,Drinks,96.35,0.00', '2,2025-10-03,Giro,0.00,96.35', '3,2025-10-04,Till,140.20,0.00', '3,2025-10-04,Bar,0.00,140.20', '4,2025-10-06,Giro,120.00,0.00', '4,2025-10-06,Till,0.00,120.00', '5,2026-02-14,Prizes,60.00,0.00', '5,2026-02-14,Drinks,18.90,0.00', '5,2026-02-14,Giro,0.00,78.90'],
    ['2025-09-15,1,450.00,1350.00', '2025-10-07,4,120.00,1470.00', '2025-10-08,2,-96.35,1373.65'], undefined, ['2025-08-01', '2026-07-31', 'Giro']),
];
const booksHidden = [
  H('one entry, a statement without lines, no expense account', books([acc('Bank', 'asset'), acc('Gifts', 'income')], ['1,2026-01-01,Bank,0.01,0.00', '1,2026-01-01,Gifts,0.00,0.01'], [])),
  H('an overdrawn bank account, a loss, income below zero after a refund', books([acc('Bank', 'asset', 5000), acc('Reserves', 'equity', 5000), acc('Dues', 'income'), acc('Rent', 'expense')], ['1,2026-03-01,Rent,300.00,0.00', '1,2026-03-01,Bank,0.00,300.00', '2,2026-03-02,Dues,12.34,0.00', '2,2026-03-02,Bank,0.00,12.34'], ['2026-03-02,1,-300.00,-250.00', '2026-03-05,2,-12.34,-262.34'])),
  H('slowest shared, entries handled in another order than booked, dates in no order', books([acc('Bank', 'asset', 100000), acc('Reserves', 'equity', 100000), acc('Sales', 'income'), acc('Costs', 'expense')],
    ['1,2026-06-20,Costs,10.00,0.00', '1,2026-06-20,Bank,0.00,10.00', '2,2026-04-05,Bank,55.00,0.00', '2,2026-04-05,Sales,0.00,55.00', '3,2026-06-19,Costs,20.00,0.00', '3,2026-06-19,Bank,0.00,20.00', '4,2026-04-06,Bank,0.00,7.50', '4,2026-04-06,Costs,7.50,0.00'], ['2026-04-06,4,-7.50,992.50', '2026-04-08,2,55.00,1047.50', '2026-06-22,3,-20.00,1027.50', '2026-06-23,1,-10.00,1017.50'])),
  H('a year from April to March with a leap day, entries on its first and last day', books([acc('Bank', 'asset', 1), acc('Reserves', 'equity', 1), acc('Dues', 'income'), acc('Post', 'expense')], ['1,2027-04-01,Bank,20.00,0.00', '1,2027-04-01,Dues,0.00,20.00', '2,2028-02-28,Post,3.20,0.00', '2,2028-02-28,Bank,0.00,3.20', '3,2028-03-31,Post,1.10,0.00', '3,2028-03-31,Bank,0.00,1.10', '4,2027-12-31,Bank,5.00,0.00', '4,2027-12-31,Dues,0.00,5.00'],
    ['2027-04-01,1,20.00,20.01', '2028-01-03,4,5.00,25.01', '2028-03-01,2,-3.20,21.81'], undefined, ['2027-04-01', '2028-03-31', 'Bank'])),
  H('accounts nobody uses, key order and spaces in the JSON, non-ASCII names, files in a folder, no final newline', noFinal(books('{\n  "accounts": [\n    {"cents": 0, "kind": "expense", "account": "Übungsraum"},\n    {"kind": "equity", "account": "Rücklage", "cents": 30550},\n    {"account": "Sparkasse Köln", "cents": 30550, "kind": "asset"},\n    {"account": "Beiträge", "kind": "income", "cents": 0},\n    {"account": "音楽", "kind": "expense", "cents": 0}\n  ],\n  "bank": "Sparkasse Köln",\n  "to": "2026-12-31",\n  "from": "2026-01-01"\n}',
    ['1,2026-07-07,Sparkasse Köln,48.00,0.00', '1,2026-07-07,Beiträge,0.00,48.00'], ['2026-07-31,1,48.00,353.50'], ['v/konten.json', 'v/buch.csv', 'v/bank.csv']))),
  H('two lines for one account in an entry, most spent shared, an expense account below zero, more than nine entries', books([acc('Reserves', 'equity', 250000), acc('Bank', 'asset', 250000), acc('b', 'expense'), acc('B', 'expense'), acc('Returns', 'expense'), acc('Misc', 'income')],
    ['1,2026-08-01,b,0.10,0.00', '1,2026-08-01,b,0.20,0.00', '1,2026-08-01,B,0.30,0.00', '1,2026-08-01,Bank,0.00,0.60', '2,2026-08-02,Bank,4.75,0.00', '2,2026-08-02,Returns,0.00,4.75',
      ...Array.from({ length: 9 }, (_, i) => [`${i + 3},2026-09-0${i + 1},Bank,1100.${i}0,0.00`, `${i + 3},2026-09-0${i + 1},Misc,0.00,1100.${i}0`]).flat()],
    ['2026-08-02,1,-0.60,2499.40', '2026-09-10,11,1100.80,3600.20', '2026-09-10,3,1100.00,4700.20'])),

  B('format: a comma as thousands separator splits the amounts of an entry', books(A, swap(J, { 8: '5,2026-02-21,Cash,1,064.50,0.00', 9: '5,2026-02-21,Dues,0.00,1,064.50' }), ST)),
  B('format: an amount written 1.250', books(A, swap(J, { 8: '5,2026-02-21,Cash,1.250,0.00', 9: '5,2026-02-21,Dues,0.00,1.250' }), ST)),
  B('format: an account of the kind misc', books(swap(A, { 7: acc('Kit', 'misc') }), J, ST)),
  B('format: the balance of the bank account in euros where cents belong', books(swap(A, { 0: acc('Bank', 'asset', 1250.4) }), J, ST)),
  B('logic: an entry whose debit and credit differ by two swapped digits', books(A, swap(J, { 2: '2,2026-01-15,Rent,201.00,0.00' }), ST)),
  B('logic: an entry number is skipped', books(A, J.filter((r) => !r.startsWith('5,')), ST)),
  B('logic: the balances at the start of the year do not match', books(swap(A, { 4: acc('Reserves', 'equity', 38040) }), J, ST)),
  B('logic: a line is gone from the statement, its balances do not follow', books(A, J, ST.filter((_, i) => i !== 2))),
  B('cross: the bank paid another amount than the journal has', books(A, J, swap(ST, { 2: '2026-02-23,4,-154.60,1245.80', 3: '2026-03-03,6,-106.25,1139.55' }))),
  B('cross: the statement starts from another balance than the accounts file', books(A, J, ['2026-01-12,1,360.00,1710.40', '2026-01-15,2,-210.00,1500.40', '2026-02-23,4,-145.60,1354.80', '2026-03-03,6,-106.25,1248.55'])),
  B('cross: an entry dated in the year before', books(A, swap(J, { 8: '5,2025-02-21,Cash,64.50,0.00', 9: '5,2025-02-21,Dues,0.00,64.50' }), ST)),
  B('cross: the bank handled an entry before the date of the entry', books(A, swap(J, { 6: '4,2026-02-26,Unpaid bills,145.60,0.00', 7: '4,2026-02-26,Bank,0.00,145.60' }), ST)),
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
  { id: 'fun-run', name: 'Places, pace, fastest legs and metres per club from course, runners and reads files', arena: 'json+csv+text', spec: runSpec, input: 'the three files named by its command-line arguments', checks: runChecks, hidden: runHidden },
  { id: 'flock-book', name: 'Breeds, litters, daily gain, sales and waiting times from a flock file and a diary', arena: 'csv+text', spec: flockSpec, input: 'the two files named by its command-line arguments', checks: flockChecks, hidden: flockHidden },
  { id: 'club-books', name: 'Balances, result, bank movements and entries still waiting from accounts, journal and statement files', arena: 'json+csv', spec: booksSpec, input: 'the three files named by its command-line arguments', checks: booksChecks, hidden: booksHidden },
];
const tasks = [];
for (const t of TASKS) tasks.push({ ...t, checks: await fill(t.id, t.checks), hidden: await fill(t.id, t.hidden, true) });
// The example in the ticket was worked out by hand: its output must be what the first visible check expects.
for (const t of tasks) if (!t.spec.endsWith(` print\n\n${t.checks[0].expect}`)) throw new Error(`${t.id}: the ticket's example and visible check 1 differ: ${t.checks[0].expect}`);
const body = `// GENERATED by gen.mjs. Bad-data held-out set 11; happy expects are what refs/<id>.py and refs/<id>.ts both print,\n// cross-checked against refs/<id>.vow by verify.mjs. Checks with bad: true have no expect. Do not hand-edit.\n` +
  `export const BAD_TASKS = ${JSON.stringify(tasks, null, 2)};\n`;
writeFileSync(new URL('./tasks.js', import.meta.url).pathname, body);
for (const t of tasks) console.log(`${t.id.padEnd(17)} visible ${t.checks.length}  hidden happy ${t.hidden.filter((c) => !c.bad).length}  hidden bad ${t.hidden.filter((c) => c.bad).length}`);
