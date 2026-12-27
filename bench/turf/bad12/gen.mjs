// Bad-data bench, held-out set 12 (2026-12-25): three CHANGE REQUESTS on the finished programs of set 11.
// Each spec is the set 11 ticket, word for word, plus a change request that adds new data and joins it with the old.
// Per task the bad checks are 3 `old:` traps (broken old data) and 3 format, 3 logic and 3 cross traps that involve the
// new data. An expected output is written only when refs/<id>.py and refs/<id>.vow print the same; the first
// visible check must also equal the example written out in the change request.
//   node bench/turf/bad12/gen.mjs   -> writes tasks.js
import { writeFileSync } from 'node:fs';
import { runOne, happyOk, isLoud, pool } from './lib.mjs';
import { BAD_TASKS as OLD } from '../bad11/tasks.js';
const REFS = new URL('./refs', import.meta.url).pathname;
const H = (trap, chk) => ({ trap, ...chk });
const B = (trap, chk) => ({ trap, bad: true, ...chk });
const text = (...rows) => rows.map((r) => r + '\n').join('');
const cut = (s) => s.replace(/\n$/, '');
// rows with some lines replaced ({ index: line }), or with extra lines after an index
const swap = (rows, changes) => rows.map((r, i) => changes[i] ?? r);
const after = (rows, i, ...extra) => [...rows.slice(0, i + 1), ...extra, ...rows.slice(i + 1)];
const example = (files, args, out) => `Example: with these files\n\n${Object.entries(files).map(([n, t]) => `${n}\n${t}`).join('\n')}\nthe command-line arguments \`${args.join(' ')}\` print\n\n${out}`;
const noFinal = (c) => ({ ...c, files: Object.fromEntries(Object.entries(c.files).map(([n, t]) => [n, cut(t)])) });
// The whole ticket: the old one unchanged, then the change request.
const ticket = (id, change) => `What the program does today\n\n${OLD.find((t) => t.id === id).spec}\n\nChange request\n\n${change}`;

// ---------- fun-run-2 (JSON, CSV, a text log and a second JSON file) ----------
const race = (id, start, entered, ...points) => ({ race: id, start, metres: points.reduce((a, p) => a + p[1], 0), entered, points: points.map(([point, metres]) => ({ point, metres })) });
const cls = (name, sex, from, to) => ({ class: name, sex, from, ...(to === undefined ? {} : { to }) });
const plus = (time, bib, seconds) => ({ time, bib, kind: 'time', seconds });
const off = (time, bib) => ({ time, bib, kind: 'out' });
const RUNH = 'bib,race,name,club,sex,born';
const CL = [cls('WJ', 'w', 0, 19), cls('W20', 'w', 20, 39), cls('W40', 'w', 40), cls('MJ', 'm', 0, 19), cls('M20', 'm', 20, 39), cls('M40', 'm', 40)];
const run = (races, runners, reads, penalties, { names = ['course.json', 'runners.csv', 'reads.txt', 'penalties.json'], end = reads.length, year = 2026, classes = CL } = {}) => ({
  files: { [names[0]]: typeof races === 'string' ? races : JSON.stringify({ year, races, classes }) + '\n', [names[1]]: text(RUNH, ...runners), [names[2]]: text(...reads, `end ${end}`),
    [names[3]]: typeof penalties === 'string' ? penalties : JSON.stringify({ penalties }) + '\n' }, args: names });
const K10 = race('10K', '09:00:00', 4, ['bridge', 2600], ['mill', 4100], ['finish', 3300]);
const K5 = race('5K', '09:30:00', 3, ['bridge', 2600], ['finish', 2400]);
const RN = ['12,10K,Ana Ruiz,Harriers,w,1991', '15,10K,Tom Lind,Göta Löpare,m,1979', '19,10K,Mei Sato,Harriers,w,2001', '22,10K,Rob Hale,Tri Club,m,1988', '31,5K,Eva Lind,Göta Löpare,w,2010', '34,5K,Sam Okoro,Harriers,m,1998', '36,5K,Joy Hale,Tri Club,w,1990'];
const RD = ['09:11:05 12 bridge', '09:12:40 15 bridge', '09:13:55 19 bridge', '09:29:20 12 mill', '09:33:10 15 mill', '09:42:10 31 bridge', '09:43:02 12 finish', '09:43:30 34 bridge', '09:49:00 15 finish', '09:53:40 31 finish', '09:56:20 34 finish'];
const PN = [plus('09:20:15', 15, 30), off('09:31:00', 19), plus('09:44:30', 31, 60), plus('09:50:05', 31, 120)];
const runEx = run([K10, K5], RN, RD, PN);
const runSpec = ticket('fun-run', `The report also has to show age classes and the penalties that the marshals give. The program now gets four file paths, in this order: the course file, the runners file, the reads file and the new penalties file, which comes from another system too.

The course file has two more keys beside "races":
- "year": the year in which the races are run;
- "classes": a list of the age classes, objects with "class" (the name of the class, a string without spaces; each class is listed once), "sex" (\`w\` or \`m\`), "from" and "to" (the youngest and the oldest age in the class, both whole numbers). The class for the oldest runners of a sex has no "to". Both sexes have at least one class, and for each sex every age from 0 up is in exactly one class. The same classes are used for all races.

The runners file now has the header \`bib,race,name,club,sex,born\`: the sex of the runner (\`w\` or \`m\`) and the year of birth, in four digits. The age of a runner is the year of the races minus the year of birth.

The penalties file is a JSON object {"penalties": [...]}, a list in time order that can be empty. Each penalty is an object with
- "time": when the marshal gave it, written like the other times;
- "bib": the runner who got it;
- "kind": \`time\` for a time penalty, or \`out\` if the runner is taken out of the race;
- "seconds": the length of a time penalty, a whole number of at least 1. Only time penalties have it.
Runners get penalties while they are out on the course, after they were timed at the first point and before they reach the last one. A runner can get \`out\` at once or after one or two time penalties, and the third penalty of a runner is always \`out\`. A runner who is out leaves the course at that moment.

What changes in the output:
- the race lines end with the number of runners who were taken out: \`race RACE N entered N started N finished N out\`. The other numbers are counted as before;
- the time of a runner who reached the last point is now the time from the start until then plus the seconds of all the runner's penalties. The order of the runners, their places, TIME and PACE all use this new time. The line also shows the class of the runner, and at the end the penalty seconds, if there are any: \`RACE PLACE NAME (CLUB) CLASS TIME PACE/km\` or \`RACE PLACE NAME (CLUB) CLASS TIME PACE/km +SECONDS\`. The legs do not change;
- after the leg lines of a race comes one line per class in which somebody reached the last point of that race, in the order of the course file: \`class RACE CLASS N finished NAME TIME\`: how many did, and the fastest of them (the same time: the lower bib);
- the stopped lines are now only for runners who were not taken out (\`stopped none\` if there are none). After them comes one line per runner who was taken out, in the order of the penalties file: \`out BIB NAME at TIME after POINT\`, with the time as it is in the penalties file and the last point where the runner was timed; or the one line \`out none\`;
- before the last line comes \`penalties N SECONDS seconds\`: the number of time penalties and their seconds added up, including those of runners who did not reach the last point.
Everything else stays as it is.

${example(runEx.files, runEx.args, `race 10K 4 entered 3 started 2 finished 1 out
race 5K 3 entered 2 started 2 finished 0 out
10K 1 Ana Ruiz (Harriers) W20 0:43:02 4:18/km
10K 2 Tom Lind (Göta Löpare) M40 0:49:30 4:57/km +30
leg 10K bridge 12 665
leg 10K mill 12 1095
leg 10K finish 12 822
class 10K W20 1 finished Ana Ruiz 0:43:02
class 10K M40 1 finished Tom Lind 0:49:30
5K 1 Sam Okoro (Harriers) M20 0:26:20 5:16/km
5K 2 Eva Lind (Göta Löpare) WJ 0:26:40 5:20/km +180
leg 5K bridge 31 730
leg 5K finish 31 690
class 5K WJ 1 finished Eva Lind 0:26:40
class 5K M20 1 finished Sam Okoro 0:26:20
stopped none
out 19 Mei Sato at 09:31:00 after bridge
club Göta Löpare 2 entered 15000 metres
club Harriers 3 entered 17600 metres
club Tri Club 2 entered 0 metres
penalties 3 210 seconds
reads 11`)}`);
const TWO = [cls('W', 'w', 0), cls('M', 'm', 0)];
const runChecks = [
  runEx,
  run([race('mile', '18:00:00', 2, ['line', 1609])], ['7,mile,Kit,Track,m,1990', '3,mile,Jo,Track,w,1985'], ['18:05:12 7 line', '18:05:59 3 line'], [], { names: ['mile.json', 'mile.csv', 'mile.txt', 'mile-p.json'] }),
  run([race('Half', '08:00:00', 3, ['lake', 7000], ['farm', 8500], ['finish', 5597]), race('Kids', '09:15:00', 3, ['lake', 700], ['finish', 900])],
    ['201,Half,Per Dahl,Nord,m,1960', '202,Half,Ida Vik,Sund,w,1987', '203,Half,Leo Moe,Nord,m,2006', '1,Kids,Pia Dahl,Nord,w,2015', '2,Kids,Max Vik,Sund,m,2014', '3,Kids,Una Moe,Nord,w,2016'],
    ['08:31:10 202 lake', '08:33:45 201 lake', '08:35:02 203 lake', '09:11:40 202 farm', '09:15:30 203 farm', '09:18:05 2 lake', '09:18:20 1 lake', '09:19:01 3 lake', '09:22:14 1 finish', '09:22:14 2 finish', '09:37:58 202 finish', '09:44:09 203 finish'],
    [plus('08:40:00', 201, 20), plus('09:19:30', 2, 15), plus('09:20:00', 202, 45), plus('09:22:00', 202, 45), off('09:25:00', 201)]),
];
const runHidden = [
  H('one runner, one point, one class per sex, no penalties', run([race('lap', '00:00:00', 1, ['line', 400])], ['1,lap,A,B,w,2003'], ['00:01:03 1 line'], [], { classes: TWO })),
  H('places shared only after the penalties, class ties, ages on both edges of a class', run([race('R', '10:00:00', 6, ['a', 1000], ['b', 1000])], ['10,R,Ten,x,m,2007', '9,R,Nine,X,m,2006', '100,R,Hundred,x,m,1987', '2,R,Two,X,m,1986', '33,R,Late,y,w,2006', '4,R,Four,y,m,1987'],
    ['10:04:00 100 a', '10:04:00 10 a', '10:04:10 9 a', '10:04:30 2 a', '10:05:00 33 a', '10:05:10 4 a', '10:08:20 9 b', '10:08:20 10 b', '10:08:20 100 b', '10:08:25 2 b', '10:09:30 33 b', '10:09:40 4 b'],
    [plus('10:04:20', 10, 5), plus('10:05:30', 9, 70), plus('10:06:00', 100, 1), plus('10:06:00', 100, 4)])),
  H('a race nobody entered and a race nobody started, no reads and no penalties', run([race('open', '11:00:00', 0, ['gate', 800], ['finish', 800]), race('club', '12:00:00', 2, ['finish', 3000])], ['5,club,Al,Hill,m,1970', '4,club,Bo,Dale,w,1971'], [], [])),
  H('out as the first, second and third penalty, a penalty that takes a time over the hour, all runners of a race out', run([race('12K', '09:00:00', 4, ['p', 6000], ['q', 6000]), race('walk', '09:00:00', 1, ['p', 1000], ['q', 1000])],
    ['1,12K,Ann,Vale,w,1995', '2,12K,Ben,Vale,m,1995', '3,12K,Cid,Moor,m,1996', '4,12K,Dee,Moor,w,1960', '5,walk,Eli,Moor,m,1950'],
    ['09:12:00 5 p', '09:28:00 1 p', '09:29:00 2 p', '09:30:00 3 p', '09:31:00 4 p', '09:59:45 1 q'],
    [off('09:13:00', 5), plus('09:29:30', 1, 10), plus('09:33:00', 1, 10), plus('09:34:00', 2, 15), plus('09:35:00', 3, 15), off('09:36:00', 2), plus('09:37:00', 3, 60), off('09:41:00', 3)])),
  H('a child of 4 and a runner of 92, a class of one age, classes in mixed order, a class named like a number', run([race('stroll', '13:00:00', 3, ['gate', 60], ['finish', 60])], ['88,stroll,Gus Orr,Vale,m,1933', '87,stroll,Lin Orr,Vale,w,2021', '86,stroll,Ned Fox,Moor,m,2008'],
    ['13:00:15 86 gate', '13:00:31 87 gate', '13:00:58 88 gate', '13:01:01 86 finish', '13:01:02 87 finish', '13:02:01 88 finish'], [plus('13:01:30', 88, 3600)], { year: 2025, classes: [cls('90', 'm', 90), cls('17', 'm', 17, 17), cls('all', 'w', 0), cls('18', 'm', 18, 89), cls('kids', 'm', 0, 16)] })),
  H('key order and spaces in the JSON, a runner who gives up with two penalties, non-ASCII names, files in a folder, no final newline', noFinal(run('{\n  "classes": [\n    {"sex": "m", "class": "Männer", "from": 0},\n    {"to": 29, "from": 0, "class": "女子", "sex": "w"},\n    {"from": 30, "sex": "w", "class": "Öldies"}\n  ],\n  "races": [\n    {"points": [{"metres": 1200, "point": "Brücke"}, {"metres": 1900, "point": "木"}, {"point": "Ziel", "metres": 900}], "entered": 2, "metres": 4000, "start": "09:00:00", "race": "Lauf-A"},\n    {"race": "Lauf-B", "start": "09:00:00", "points": [{"point": "木", "metres": 1500}, {"point": "Brücke", "metres": 1900}, {"point": "Ziel", "metres": 700}], "entered": 2, "metres": 4100}\n  ],\n  "year": 2024\n}',
    ['4,Lauf-A,Zoë Weiß,Öst,w,1994', '3,Lauf-B,山田 花子,Zug,w,1995', '2,Lauf-B,Émile,Öst,m,1999', '1,Lauf-A,Ola,Åre,m,1980'], ['09:05:00 4 Brücke', '09:05:30 1 Brücke', '09:06:10 3 木', '09:06:11 2 木', '09:13:20 1 木', '09:13:45 4 木', '09:14:50 3 Brücke', '09:17:20 1 Ziel', '09:18:10 4 Ziel', '09:18:12 3 Ziel'],
    '{ "penalties": [\n  {"seconds": 10, "kind": "time", "bib": 2, "time": "09:07:00"},\n  {"kind": "time", "bib": 1, "time": "09:07:00", "seconds": 50},\n  {"bib": 2, "seconds": 20, "time": "09:08:09", "kind": "time"}\n] }\n', { names: ['tag1/k.json', 'tag1/l.csv', 'tag1/z.txt', 'tag1/s.json'] }))),

  B('old: fewer reads in the file than its end line says', run([K10, K5], RN, RD.slice(0, 10), PN, { end: 11 })),
  B('old: the distances of the points do not add up to the length of the race', run([K10, { ...K5, metres: 5200 }], RN, RD, PN)),
  B('old: a 5K runner is timed at a point that is only on the 10K', run([K10, K5], RN, after(RD, 7, '09:47:30 34 mill'), PN)),
  B('format: a year of birth in two digits', run([K10, K5], swap(RN, { 5: '34,5K,Sam Okoro,Harriers,m,98' }), RD, PN)),
  B('format: a penalty of the kind foul', run([K10, K5], RN, RD, after(PN, 1, { time: '09:34:20', bib: 15, kind: 'foul' }))),
  B('format: a digit of the time at which a runner was taken out could not be read', run([K10, K5], RN, RD, swap(PN, { 1: off('09:3?:00', 19) }))),
  B('logic: two classes share the ages 35 to 39', run([K10, K5], RN, RD, PN, { classes: swap(CL, { 2: cls('W35', 'w', 35) }) })),
  B('logic: a time penalty for a runner who was already taken out', run([K10, K5], RN, RD, after(PN, 1, plus('09:41:00', 19, 30)))),
  B('logic: a runner gets a third time penalty and finishes', run([K10, K5], RN, RD, after(PN, 1, plus('09:36:00', 15, 30), plus('09:40:10', 15, 30)))),
  B('cross: a runner is timed at the finish after being taken out', run([K10, K5], RN, RD, swap(PN, { 3: off('09:50:05', 31) }))),
  B('cross: a runner gets a penalty after reaching the finish', run([K10, K5], RN, RD, [...PN, plus('09:58:40', 34, 30)])),
  B('cross: a finisher of the 5K was born in the year of the race', run([K10, K5], swap(RN, { 5: '34,5K,Sam Okoro,Harriers,m,2026' }), RD, PN)),
];

// ---------- flock-book-2 (two CSV files and a text diary) ----------
const FH = 'tag,sex,born,mother,breed,status', PH = 'ram,from,to,ewes';
const flock = (animals, diary, pairs, names = ['flock.csv', 'diary.txt', 'pairings.csv']) => ({ files: { [names[0]]: text(FH, ...animals), [names[1]]: text(...diary), [names[2]]: text(PH, ...pairs) }, args: names });
const F = ['23-01,ewe,2023-03-12,-,Texel,alive', '23-02,ewe,2023-04-02,-,Texel,alive', '23-05,ram,2023-03-20,-,Suffolk,alive', '24-03,ram,2024-02-05,-,Suffolk,sold', '24-07,ewe,2024-03-30,-,Suffolk,dead', '25-01,ewe,2025-03-08,23-01,Texel,alive', '25-02,ram,2025-03-08,23-01,Texel,sold',
  '26-01,ewe,2026-03-03,23-01,Texel,alive', '26-02,ram,2026-03-11,24-07,Suffolk,alive', '26-03,ewe,2026-03-11,24-07,Suffolk,alive'];
const D = ['2025-03-08 lambed 23-01 2', '2025-05-20 sheared 23-01 3.4 medium', '2025-05-20 sheared 23-02 3.1 fine', '2025-05-21 sheared 23-05 4.6 coarse', '2025-06-01 weighed 25-01 31.5', '2025-06-01 weighed 25-02 33.0', '2025-07-04 sold 24-03 95.00', '2025-08-20 treated 25-02 28', '2025-09-30 weighed 25-02 48.2', '2025-10-04 sold 25-02 142.50',
  '2026-03-03 lambed 23-01 1', '2026-03-11 lambed 24-07 2', '2026-03-15 died 24-07', '2026-05-02 weighed 26-01 19.4', '2026-05-02 weighed 26-02 17.8', '2026-06-13 weighed 26-01 30.1', '2026-06-13 weighed 26-02 29.0', '2026-06-13 weighed 23-01 78.5', '2026-06-14 sheared 23-01 3.7 medium', '2026-06-20 treated 26-02 21'];
const P = ['24-03,2024-10-05,2024-10-30,23-01 23-02', '23-05,2025-09-30,2025-11-03,23-01 23-02 24-07'];
const flockEx = flock(F, D, P);
const flockSpec = ticket('flock-book', `The report also has to show the fathers of the lambs and the wool. The program now gets three file paths, in this order: the flock file, the diary file and the new pairings file, which comes from another system too.

The pairings file is a CSV file with the header \`ram,from,to,ewes\`. Every other line, in no particular order, is one group of ewes that was put in a field with a ram:
- ram: the tag of the ram;
- from, to: the first and the last day they were together, both included;
- ewes: the tags of the ewes in the group, at least one, separated by single spaces and each named once.
A ram or a ewe is in one group at a time, so two lines with the same animal have no day in common. The file has all groups that were together on the farm and had been split up again by the date of the last line of the diary. If there never was one, it has no lines but the header.

A ewe can be mated on any day she is with the ram, and she lambs 140 to 155 days after the day on which she was mated. For every litter in the diary there is exactly one line in the pairings file that names the ewe and has such a day. The ram on that line is the father of the whole litter.

The diary has one more event, with two values: \`2025-05-20 sheared 23-01 3.4 medium\`: the wool of the animal was cut off. The first value is the weight of the wool (its fleece) in kg, more than 0 and always with one decimal; the second is its grade: \`fine\`, \`medium\` or \`coarse\`.

What changes in the output:
- the breed lines end with the weight of all wool cut from animals of the breed, whether they are alive or not: \`breed BREED N alive N born here KG wool\`;
- the ewe lines end with the father of the last litter: \`ewe TAG N litters N lambs last DATE by RAM\`;
- after the ewe lines comes one line per ram that is in the pairings file, in the order of the flock file: \`ram TAG N ewes N litters N lambs\`: how many different ewes it was ever put with, and the litters and lambs it is the father of;
- after the heaviest line comes one line per grade that was cut, in the order fine, medium, coarse: \`wool GRADE N fleeces KG\`, with the number of fleeces and their weight together; or the one line \`wool none\`. Then \`best fleece TAG KG\`: the heaviest fleece and the animal it came from (if several share the weight, the first of them in the diary), or \`best fleece none\`.
Everything else stays as it is.

${example(flockEx.files, flockEx.args, `flock 5 ewes 2 rams 2 sold 1 dead
breed Suffolk 3 alive 2 born here 4.6 wool
breed Texel 4 alive 3 born here 10.2 wool
ewe 23-01 2 litters 3 lambs last 2026-03-03 by 23-05
ewe 24-07 1 litters 2 lambs last 2026-03-11 by 23-05
ram 23-05 3 ewes 2 litters 3 lambs
ram 24-03 2 ewes 1 litters 2 lambs
gain 25-02 33.0 to 48.2 126 g/day
gain 26-01 19.4 to 30.1 255 g/day
gain 26-02 17.8 to 29.0 267 g/day
sold 24-03 95.00 at 515 days
sold 25-02 142.50 at 210 days
heaviest 23-01 78.5
wool fine 1 fleeces 3.1
wool medium 2 fleeces 7.1
wool coarse 1 fleeces 4.6
best fleece 23-05 4.6
wait 26-02 until 2026-07-11
income 237.50`)}`);
const flockChecks = [
  flockEx,
  flock(['24-11,ewe,2024-04-01,-,Merino,alive', '24-12,ram,2024-04-09,-,Merino,sold'], ['2024-09-01 weighed 24-12 38.0', '2024-09-01 weighed 24-11 35.5', '2024-10-01 weighed 24-12 44.6', '2024-10-02 sold 24-12 101.00'], [], ['merino.csv', 'merino.txt', 'merino-p.csv']),
  flock(['21-04,ewe,2021-02-20,-,Dorper,alive', '21-09,ewe,2021-03-01,-,Cheviot,sold', '21-30,ram,2021-03-02,-,Cheviot,alive', '23-31,ewe,2023-03-17,21-04,Dorper,alive', '24-40,ram,2024-03-22,21-04,Dorper,alive', '24-41,ram,2024-03-22,21-04,Dorper,dead', '24-50,ewe,2024-04-05,21-09,Cheviot,alive'],
    ['2023-03-17 lambed 21-04 1', '2023-06-01 sheared 21-09 2.8 fine', '2023-06-01 sheared 21-30 3.0 fine', '2024-03-22 lambed 21-04 2', '2024-04-05 lambed 21-09 1', '2024-04-06 died 24-41', '2024-07-01 weighed 24-40 28.4', '2024-07-01 weighed 24-50 24.9', '2024-08-05 treated 21-09 14', '2024-08-19 sold 21-09 88.00', '2024-08-20 weighed 24-40 41.9', '2024-08-20 weighed 24-50 37.0', '2024-08-21 treated 24-50 7', '2024-08-21 treated 23-31 35'],
    ['21-30,2023-10-20,2023-11-20,21-04 21-09', '21-30,2022-10-08,2022-10-28,21-04']),
];
const flockHidden = [
  H('one animal and one line, no pairings, no wool', flock(['20-01,ram,2020-05-05,-,Texel,dead'], ['2026-01-09 died 20-01'], [])),
  H('lambs exactly 140 days after the first day and 155 days after the last day, two rams right after each other, a group of one day', flock(['22-01,ewe,2022-01-01,-,A,alive', '22-02,ewe,2022-01-01,-,A,alive', '22-03,ram,2022-01-01,-,A,alive', '22-04,ram,2022-01-01,-,B,alive', '22-05,ewe,2022-01-01,-,B,alive', '24-01,ewe,2024-03-01,22-01,A,alive', '24-02,ram,2024-03-26,22-02,A,alive', '24-03,ewe,2024-04-02,22-05,B,alive'],
    ['2024-03-01 lambed 22-01 1', '2024-03-26 lambed 22-02 1', '2024-04-02 lambed 22-05 1'],
    ['22-04,2023-11-06,2023-11-20,22-01 22-02', '22-03,2023-10-13,2023-10-22,22-01 22-02', '22-04,2023-10-28,2023-10-31,22-05', '22-03,2023-11-15,2023-11-15,22-05'])),
  H('litters of three around a leap day, a father that was sold, a daughter with the same ram, a ewe that dies on the day it lambs', flock(['22-01,ewe,2022-02-28,-,Lleyn,dead', '22-09,ram,2022-03-01,-,Lleyn,sold', '24-01,ewe,2024-02-29,22-01,Lleyn,alive', '24-02,ram,2024-02-29,22-01,Lleyn,sold', '24-03,ram,2024-02-29,22-01,Lleyn,dead', '25-01,ram,2025-03-20,22-01,Lleyn,alive', '25-02,ewe,2025-03-20,22-01,Lleyn,alive', '25-03,ewe,2025-03-21,24-01,Lleyn,alive'],
    ['2024-02-29 lambed 22-01 3', '2024-03-01 died 24-03', '2024-05-10 sheared 22-09 2.9 coarse', '2024-12-24 sold 22-09 310.00', '2025-03-01 sold 24-02 99.99', '2025-03-20 lambed 22-01 2', '2025-03-20 died 22-01', '2025-03-21 lambed 24-01 1'],
    ['22-09,2023-09-25,2023-10-15,22-01', '22-09,2024-10-10,2024-11-10,24-01 22-01'])),
  H('best fleece shared, wool of animals that are gone, one grade only, sums of tenths, a lamb with little wool', flock(['19-77,ewe,2019-04-04,-,Romney,alive', '19-78,ewe,2019-04-04,-,Romney,dead', '19-79,ram,2019-04-04,-,Romney,sold', '19-80,ram,2019-04-04,-,Drysdale,alive', '25-04,ewe,2025-04-01,-,Drysdale,alive'],
    ['2024-06-01 sheared 19-79 6.1 coarse', '2024-06-01 sheared 19-77 0.1 coarse', '2024-06-01 sheared 19-78 0.2 coarse', '2025-06-03 sheared 19-78 6.1 coarse', '2025-06-03 sheared 19-77 5.9 coarse', '2025-10-01 weighed 25-04 21.0', '2025-10-01 sheared 25-04 0.4 coarse', '2025-11-01 weighed 19-77 80.3', '2025-12-01 weighed 19-77 60.0', '2025-12-24 died 19-78', '2026-02-02 sold 19-79 1250.00'], [])),
  H('rams without a litter, the same ewes in two years, long tags, non-ASCII breeds, files in a folder, no final newline', noFinal(flock(['24-100,ewe,2022-03-01,-,Île-de-France,alive', '24-20,ram,2022-03-02,-,texel,alive', '24-1003,ram,2022-03-03,-,Åsen,alive', '24-99,ewe,2022-03-04,-,Texel Blue,alive'], ['2024-12-31 weighed 24-1003 55.0', '2024-12-31 sheared 24-99 2.0 fine', '2025-01-01 weighed 24-1003 55.1'],
    ['24-1003,2023-10-01,2023-11-01,24-100 24-99', '24-20,2023-11-02,2023-11-30,24-99', '24-1003,2024-12-01,2025-01-01,24-99 24-100'], ['farm/f.csv', 'farm/d.txt', 'farm/p.csv']))),
  H('many events on one day, a ewe and a ram sold right after their pairing, shearing on the day of a sale', flock(['26-04,ewe,2023-04-01,-,Mix,sold', '26-08,ram,2023-04-02,-,Mix,sold', '26-05,ram,2026-04-01,26-04,Mix,sold', '26-06,ewe,2026-04-01,26-04,Mix,sold', '26-07,ewe,2024-01-01,-,Mix,alive'],
    ['2025-11-20 sold 26-08 0.70', '2026-03-31 weighed 26-04 90.0', '2026-04-01 lambed 26-04 2', '2026-04-01 weighed 26-04 81.5', '2026-04-01 weighed 26-05 4.4', '2026-04-01 weighed 26-06 4.1', '2026-04-02 weighed 26-05 4.6', '2026-04-02 sold 26-05 0.10', '2026-04-02 sold 26-06 0.20', '2026-04-02 sheared 26-04 3.3 fine', '2026-04-02 sold 26-04 1100.10', '2026-04-02 treated 26-07 1'],
    ['26-08,2025-11-01,2025-11-20,26-07 26-04'])),

  B('old: a birthday written 14/03/2023', flock(swap(F, { 0: '23-01,ewe,14/03/2023,-,Texel,alive' }), D, P)),
  B('old: the heaviest animal weighed is not in the flock file', flock(F, after(D, 17, '2026-06-13 weighed 23-08 84.0'), P)),
  B('old: an animal the diary sold is alive in the flock file', flock(swap(F, { 3: '24-03,ram,2024-02-05,-,Suffolk,alive' }), D, P)),
  B('format: the list of ewes is cut off in the middle of the last tag', flock(F, D, swap(P, { 1: '23-05,2025-09-30,2025-11-03,23-01 23-02 24-' }))),
  B('format: a fleece that was not weighed is exported as 0.0', flock(F, swap(D, { 2: '2025-05-20 sheared 23-02 0.0 fine' }), P)),
  B('format: a fleece with two grades, medium/coarse', flock(F, swap(D, { 18: '2026-06-14 sheared 23-01 3.7 medium/coarse' }), P)),
  B('logic: the ram is also named as a ewe of its own group', flock(F, D, swap(P, { 1: '23-05,2025-09-30,2025-11-03,23-01 23-05 24-07' }))),
  B('logic: a ram is in two groups in the same weeks', flock(F, D, [...P, '23-05,2025-10-10,2025-11-01,25-01'])),
  B('logic: a fleece weighs more than the animal did the day before', flock(F, swap(D, { 18: '2026-06-14 sheared 23-01 79.1 medium' }), P)),
  B('cross: no pairing is 140 to 155 days before two of the litters', flock(F, D, swap(P, { 1: '23-05,2025-10-30,2025-12-03,23-01 23-02 24-07' }))),
  B('cross: the father of a litter was 23 days old when it was put with the ewes', flock(swap(F, { 3: '24-03,ram,2024-09-12,-,Suffolk,sold' }), D, P)),
  B('cross: two rams can be the father of one litter', flock(F, D, ['24-03,2024-10-05,2024-10-12,23-01 23-02', '23-05,2024-10-14,2024-10-30,23-01 23-02', P[1]])),
];

// ---------- club-books-2 (JSON and three CSV files) ----------
const JH = 'entry,date,account,debit,credit', SH = 'date,entry,amount,balance', BH = 'bill,supplier,number,date,due,currency,amount,booked,paid';
const acc = (account, kind, cents = 0) => ({ account, kind, cents });
const exp = (account, budget) => ({ account, kind: 'expense', cents: 0, budget });
const books = (accounts, journal, statement, bills, names = ['accounts.json', 'journal.csv', 'statement.csv', 'bills.csv'], [from, to, bank, owed] = ['2026-01-01', '2026-12-31', 'Bank', 'Unpaid bills']) => ({
  files: { [names[0]]: typeof accounts === 'string' ? accounts : JSON.stringify({ from, to, bank, bills: owed, accounts }) + '\n', [names[1]]: text(JH, ...journal), [names[2]]: text(SH, ...statement), [names[3]]: text(BH, ...bills) }, args: names });
// the lines of one entry: [account, debit] or [account, 0, credit], in cents
const eur = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
const entry = (no, date, ...rows) => rows.map(([a, d, c = 0]) => `${no},${date},${a},${eur(d)},${eur(c)}`);
const A = [acc('Bank', 'asset', 125040), acc('Cash', 'asset', 8000), acc('Loan', 'liability', 50000), acc('Unpaid bills', 'liability'), acc('Reserves', 'equity', 83040), acc('Dues', 'income'), exp('Rent', 84000), exp('Kit', 100000), exp('Office', 25000), exp('Interest', 2500)];
const E = {
  1: ['2026-01-10', ['Bank', 36000], ['Dues', 0, 36000]], 2: ['2026-01-15', ['Rent', 21000], ['Bank', 0, 21000]], 3: ['2026-02-02', ['Kit', 14560], ['Unpaid bills', 0, 14560]], 4: ['2026-02-20', ['Unpaid bills', 14560], ['Bank', 0, 14560]],
  5: ['2026-02-21', ['Cash', 6450], ['Dues', 0, 6450]], 6: ['2026-03-03', ['Loan', 10000], ['Interest', 625], ['Bank', 0, 10625]], 7: ['2026-03-05', ['Office', 4000], ['Unpaid bills', 0, 4000]], 8: ['2026-03-12', ['Office', 5250], ['Unpaid bills', 0, 5250]],
  9: ['2026-03-20', ['Rent', 3820], ['Unpaid bills', 0, 3820]], 10: ['2026-04-10', ['Unpaid bills', 9250], ['Bank', 0, 9250]], 11: ['2026-04-14', ['Kit', 124360], ['Unpaid bills', 0, 124360]] };
const journal = (changes = {}) => Object.entries({ ...E, ...changes }).flatMap(([no, [date, ...rows]]) => entry(no, date, ...rows));
const J = journal();
const ST = ['2026-01-12,1,360.00,1610.40', '2026-01-15,2,-210.00,1400.40', '2026-02-23,4,-145.60,1254.80', '2026-03-03,6,-106.25,1148.55'];
const BL = ['B1,Sport Berg,5512,2026-01-30,2026-03-01,EUR,145.60,3,4', 'B2,Print AG,A-77,2026-03-04,2026-04-03,EUR,40.00,7,10', 'B3,Print AG,A-81,2026-03-11,2026-04-10,EUR,52.50,8,10', 'B4,City Works,26/0311,2026-03-18,2026-04-01,EUR,38.20,9,-', 'B5,Sport Berg,5630,2026-04-13,2026-05-13,EUR,1243.60,11,-'];
const booksEx = books(A, J, ST, BL);
const booksSpec = ticket('club-books', `The report also has to show the budgets and the bills of the suppliers. The program now gets four file paths, in this order: the accounts file, the journal file, the statement file and the new bills file, which comes from another system too.

The accounts file has two more keys:
- each expense account has "budget": what the club plans to spend on it in the whole financial year, a whole number of euro cents, 0 or more. The other accounts do not have it;
- beside "bank" there is "bills": the name of the liability account for the bills that are not paid yet. Its balance at the start of the year is 0.

The bills file is a CSV file with the header \`bill,supplier,number,date,due,currency,amount,booked,paid\`. Every other line is one bill the club got this year, listed once. There can be none.
- bill: the club's own name for the bill, without spaces and different for every bill;
- supplier: who sent it;
- number: the number the supplier gave it. A supplier gives every bill another number, but two suppliers can use the same one;
- date, due: the date on the bill, and the last day on which it can be paid in time, which is that date or later;
- currency: \`EUR\`, as the books are in euros;
- amount: in euros with two decimals, more than 0;
- booked: the number of the journal entry with which the bill was booked. Every bill has an entry of its own, dated on the date of the bill or later, with the whole amount as a credit on the account for the bills;
- paid: the number of the journal entry with which it was paid, or \`-\` if it is not paid yet. That entry is dated on the same day as the one in booked or later. A bill is always paid at once and in full. One entry can pay several bills of one supplier, never of two, and has the amount of all of them together as a debit on the account for the bills.
An entry has at most one line for the account for the bills. Nothing else is booked on that account, so its balance is always what the bills not paid yet add up to.

What changes in the output:
- the lines of the expense accounts show the budget and what is left of it: \`ACCOUNT expense BALANCE budget BUDGET left LEFT\`. LEFT is the budget minus the balance, with a minus sign in front if below zero;
- the waiting line of an entry that pays bills ends with \`for\` and those bills, in the order of the bills file and separated by single spaces: \`waiting ENTRY DATE AMOUNT for BILL BILL\`;
- after the most spent line comes one line per supplier in the bills file, in Unicode code point order: \`supplier SUPPLIER N bills AMOUNT open OPEN\`: the number of its bills, their amounts together, and the amounts of those not paid yet together;
- then one line per bill that is not paid yet, the earliest due date first (the same date: in the order of the bills file): \`due DATE BILL SUPPLIER AMOUNT\`, with the word \`late\` after it (\`due DATE BILL SUPPLIER AMOUNT late\`) if the due date is before the latest date in the journal; or the one line \`due none\`;
- then \`paid N bills N late\`: how many bills are paid, and how many of those were paid with an entry dated after their due date.
Everything else stays as it is; the bank line is still the last one.

${example(booksEx.files, booksEx.args, `Bank asset 1056.05
Cash asset 144.50
Loan liability 400.00
Unpaid bills liability 1281.80
Reserves equity 830.40
Dues income 424.50
Rent expense 248.20 budget 840.00 left 591.80
Kit expense 1389.20 budget 1000.00 left -389.20
Office expense 92.50 budget 250.00 left 157.50
Interest expense 6.25 budget 25.00 left 18.75
income 424.50 expense 1736.15 result -1311.65
month 2026-01 2 entries in 360.00 out 210.00
month 2026-02 3 entries in 0.00 out 145.60
month 2026-03 4 entries in 0.00 out 106.25
month 2026-04 2 entries in 0.00 out 92.50
waiting 10 2026-04-10 -92.50 for B2 B3
slowest 4 3 days
most spent Kit 1389.20
supplier City Works 1 bills 38.20 open 38.20
supplier Print AG 2 bills 92.50 open 0.00
supplier Sport Berg 2 bills 1389.20 open 1243.60
due 2026-04-01 B4 City Works 38.20 late
due 2026-05-13 B5 Sport Berg 1243.60
paid 3 bills 1 late
bank 1148.55 books 1056.05`)}`);
const booksChecks = [
  booksEx,
  books([acc('Bank', 'asset', 20000), acc('Reserves', 'equity', 20000), acc('Unpaid bills', 'liability'), acc('Tickets', 'income'), exp('Hall', 10000)], [...entry(1, '2026-05-04', ['Hall', 8000], ['Bank', 0, 8000]), ...entry(2, '2026-05-09', ['Bank', 21250], ['Tickets', 0, 21250])], ['2026-05-06,1,-80.00,120.00', '2026-05-11,2,212.50,332.50'], [], ['a.json', 'j.csv', 's.csv', 'b.csv']),
  books([acc('Giro', 'asset', 90000), acc('Till', 'asset', 1500), acc('Creditors', 'liability'), acc('Capital', 'equity', 91500), acc('Fees', 'income'), acc('Bar', 'income'), exp('Drinks', 12000), exp('Prizes', 0)],
    [...entry(1, '2025-09-12', ['Giro', 45000], ['Fees', 0, 45000]), ...entry(2, '2025-10-03', ['Drinks', 9635], ['Creditors', 0, 9635]), ...entry(3, '2025-10-04', ['Till', 14020], ['Bar', 0, 14020]), ...entry(4, '2025-10-06', ['Giro', 12000], ['Till', 0, 12000]), ...entry(5, '2026-02-14', ['Prizes', 6000], ['Drinks', 1890], ['Creditors', 0, 7890]), ...entry(6, '2025-10-20', ['Creditors', 9635], ['Giro', 0, 9635])],
    ['2025-09-15,1,450.00,1350.00', '2025-10-07,4,120.00,1470.00', '2025-10-21,6,-96.35,1373.65'], ['R-9,Bier & Co,1001,2025-10-01,2025-10-15,EUR,96.35,2,6', 'R-10,Bier & Co,1044,2026-02-14,2026-02-14,EUR,78.90,5,-'], undefined, ['2025-08-01', '2026-07-31', 'Giro', 'Creditors']),
];
const S0 = [acc('Bank', 'asset', 100000), acc('Cash', 'asset', 10000), acc('Reserves', 'equity', 110000), acc('Unpaid bills', 'liability'), acc('Dues', 'income')];
const booksHidden = [
  H('one entry, a statement and a bills file without lines, no expense account', books([acc('Bank', 'asset'), acc('Gifts', 'income'), acc('Unpaid bills', 'liability')], entry(1, '2026-01-01', ['Bank', 1], ['Gifts', 0, 1]), [], [])),
  H('one number at two suppliers, one payment for three bills, paid on the due date, a bill paid from the till', books([...S0, exp('Food', 5000), exp('Wool', 0)],
    [...entry(1, '2026-03-02', ['Food', 1000], ['Unpaid bills', 0, 1000]), ...entry(2, '2026-03-03', ['Food', 2000], ['Unpaid bills', 0, 2000]), ...entry(3, '2026-03-04', ['Unpaid bills', 0, 2000], ['Food', 2000]), ...entry(4, '2026-03-05', ['Wool', 777], ['Unpaid bills', 0, 777]), ...entry(5, '2026-03-20', ['Unpaid bills', 5000], ['Bank', 0, 5000]), ...entry(6, '2026-03-21', ['Unpaid bills', 777], ['Cash', 0, 777])],
    ['2026-03-20,5,-50.00,950.00'], ['a,Zed,1,2026-03-01,2026-03-20,EUR,10.00,1,5', 'b,Zed,2,2026-03-01,2026-03-19,EUR,20.00,2,5', 'c,anna,1,2026-03-05,2026-03-21,EUR,7.77,4,6', 'd,Zed,3,2026-03-02,2026-04-01,EUR,20.00,3,5'])),
  H('entries and bills in no order of date, booked and paid on one day, equal due dates, a due date that is the latest date', books([...S0, exp('Costs', 9000)],
    [...entry(1, '2026-06-20', ['Costs', 3000], ['Unpaid bills', 0, 3000]), ...entry(2, '2026-04-05', ['Costs', 1000], ['Unpaid bills', 0, 1000]), ...entry(3, '2026-04-06', ['Unpaid bills', 1500], ['Bank', 0, 1500]), ...entry(4, '2026-04-06', ['Costs', 1500], ['Unpaid bills', 0, 1500]), ...entry(5, '2026-05-01', ['Costs', 3500], ['Unpaid bills', 0, 3500])],
    [], ['Z,S 1,x,2026-06-20,2026-06-20,EUR,30.00,1,-', 'Y,S 2,y,2026-04-06,2026-04-06,EUR,15.00,4,3', 'X,S 1,z,2026-04-01,2026-06-19,EUR,10.00,2,-', 'W,S 2,w,2026-04-01,2026-06-19,EUR,35.00,5,-'])),
  H('a year from April to March with a leap day, a bill due in the next year, a budget used up exactly', books([acc('Bank', 'asset', 5000), acc('Reserves', 'equity', 5000), acc('Unpaid bills', 'liability'), acc('Dues', 'income'), exp('Post', 430)],
    [...entry(1, '2027-04-01', ['Bank', 2000], ['Dues', 0, 2000]), ...entry(2, '2028-02-29', ['Post', 320], ['Unpaid bills', 0, 320]), ...entry(3, '2028-03-31', ['Post', 110], ['Unpaid bills', 0, 110]), ...entry(4, '2028-03-01', ['Unpaid bills', 320], ['Bank', 0, 320])],
    ['2027-04-01,1,20.00,70.00', '2028-03-02,4,-3.20,66.80'], ['1,Post,28-1,2028-02-29,2028-02-29,EUR,3.20,2,4', '2,Post,28-2,2028-03-31,2028-04-30,EUR,1.10,3,-'], undefined, ['2027-04-01', '2028-03-31', 'Bank', 'Unpaid bills'])),
  H('key order and spaces in the JSON, non-ASCII names, files in a folder, no final newline', noFinal(books('{\n  "accounts": [\n    {"budget": 100000, "cents": 0, "kind": "expense", "account": "Übungsraum"},\n    {"kind": "equity", "account": "Rücklage", "cents": 30550},\n    {"account": "Sparkasse Köln", "cents": 30550, "kind": "asset"},\n    {"account": "Beiträge", "kind": "income", "cents": 0},\n    {"account": "Offene Rechnungen", "kind": "liability", "cents": 0},\n    {"account": "音楽", "kind": "expense", "budget": 0, "cents": 0}\n  ],\n  "bills": "Offene Rechnungen",\n  "bank": "Sparkasse Köln",\n  "to": "2026-12-31",\n  "from": "2026-01-01"\n}',
    [...entry(1, '2026-07-07', ['Sparkasse Köln', 4800], ['Beiträge', 0, 4800]), ...entry(2, '2026-07-08', ['Übungsraum', 2500], ['Offene Rechnungen', 0, 2500]), ...entry(3, '2026-07-08', ['音楽', 1999], ['Offene Rechnungen', 0, 1999])], ['2026-07-31,1,48.00,353.50'], ['ß1,Öhm GmbH,7,2026-07-01,2026-07-31,EUR,25.00,2,-', 'ß2,Zahn,7,2026-07-08,2026-07-10,EUR,19.99,3,-'], ['v/konten.json', 'v/buch.csv', 'v/bank.csv', 'v/rechnungen.csv']))),
  H('a refund that takes an expense account below zero, more than nine entries, a bill over two accounts, a bill paid from the bank and the till', books([...S0, exp('b', 100), exp('B', 100), exp('Returns', 0)],
    [...entry(1, '2026-08-01', ['b', 30], ['B', 30], ['Unpaid bills', 0, 60]), ...entry(2, '2026-08-02', ['Bank', 475], ['Returns', 0, 475]), ...Array.from({ length: 8 }, (_, i) => entry(i + 3, `2026-09-0${i + 1}`, ['Bank', 110010 + i * 10], ['Dues', 0, 110010 + i * 10])).flat(), ...entry(11, '2026-09-10', ['Unpaid bills', 60], ['Bank', 0, 50], ['Cash', 0, 10])],
    ['2026-08-03,2,4.75,1004.75', '2026-09-10,10,1100.80,2105.55', '2026-09-11,11,-0.50,2105.05'], ['0,0 Ltd,0,2026-07-15,2026-08-15,EUR,0.60,1,11'])),

  B('old: an entry whose debit and credit differ by two swapped digits', books(A, journal({ 2: ['2026-01-15', ['Rent', 20100], ['Bank', 0, 21000]] }), ST, BL)),
  B('old: the balances at the start of the year do not match', books(swap(A, { 4: acc('Reserves', 'equity', 38040) }), J, ST, BL)),
  B('old: a line is gone from the statement, its balances do not follow', books(A, J, ST.filter((_, i) => i !== 1), BL)),
  B('format: a spreadsheet rounded the amount of a bill to 1.24E+03', books(A, J, ST, swap(BL, { 4: BL[4].replace('1243.60', '1.24E+03') }))),
  B('format: a due date in the year 0026', books(A, J, ST, swap(BL, { 4: BL[4].replace('2026-05-13', '0026-05-13') }))),
  B('format: a bill in dollars', books(A, J, ST, swap(BL, { 3: BL[3].replace('EUR', 'USD') }))),
  B('logic: the same bill of a supplier is entered twice', books(A, journal({ 11: ['2026-04-14', ['Kit', 14560], ['Unpaid bills', 0, 14560]] }), ST, swap(BL, { 4: 'B5,Sport Berg,5512,2026-01-30,2026-03-01,EUR,145.60,11,-' }))),
  B('logic: two bills were booked with one entry', books(A, journal({ 8: ['2026-03-12', ['Office', 4000], ['Unpaid bills', 0, 4000]], 10: ['2026-04-10', ['Unpaid bills', 8000], ['Bank', 0, 8000]] }), ST, swap(BL, { 2: 'B3,Print AG,A-81,2026-03-04,2026-04-10,EUR,40.00,7,10' }))),
  B('logic: one entry pays bills of two suppliers', books(A, J, ST, swap(BL, { 2: BL[2].replace('Print AG', 'City Works') }))),
  B('cross: a bill the journal has paid is not paid in the bills file', books(A, J, ST, swap(BL, { 0: BL[0].replace(/4$/, '-') }))),
  B('cross: a bill is paid by the entry for the loan, which has no line for the bills', books(A, J, ST, swap(BL, { 0: BL[0].replace(/3,4$/, '3,6') }))),
  B('cross: the journal pays a bill a second time', books(A, journal({ 12: ['2026-04-16', ['Unpaid bills', 14560], ['Bank', 0, 14560]] }), ST, BL)),
];

async function fill(id, list, hidden) {
  return pool(list, async (c) => {
    const chk = { args: c.args, files: c.files }, label = `${id} [${c.trap ?? 'visible'}]`;
    const [py, vow] = [await runOne(`${REFS}/${id}.py`, chk), await runOne(`${REFS}/${id}.vow`, chk)];
    if (process.argv.includes('-v') && c.bad) console.log(`${label}\n   ${py.stderr.trim()}\n   ${vow.stderr.trim()}`);
    if (c.bad) {
      if (!isLoud(py) || !isLoud(vow)) throw new Error(`${label}: a ref is not loud: ${JSON.stringify({ py, vow })}`);
      return { ...chk, trap: c.trap, bad: true };
    }
    if (py.code !== 0) throw new Error(`${label}: py ref failed on a happy check: ${py.stderr}`);
    const r = { ...chk, expect: py.stdout.replace(/\n+$/, '') };
    if (!happyOk(vow, r)) throw new Error(`${label}: the refs differ\npy:\n${py.stdout}\nvow:\n${vow.stdout}${vow.stderr}`);
    if (hidden) r.trap = c.trap;
    return r;
  });
}
const four = 'the four files named by its command-line arguments', three = 'the three files named by its command-line arguments';
const TASKS = [
  { id: 'fun-run-2', name: 'Change request: age classes and penalties in the fun-run report', arena: 'json+csv+text', spec: runSpec, input: four, checks: runChecks, hidden: runHidden },
  { id: 'flock-book-2', name: 'Change request: fathers of the lambs and wool in the flock-book report', arena: 'csv+text', spec: flockSpec, input: three, checks: flockChecks, hidden: flockHidden },
  { id: 'club-books-2', name: 'Change request: budgets and bills of suppliers in the club-books report', arena: 'json+csv', spec: booksSpec, input: four, checks: booksChecks, hidden: booksHidden },
];
const tasks = [];
for (const t of TASKS) tasks.push({ ...t, checks: await fill(t.id, t.checks), hidden: await fill(t.id, t.hidden, true) });
// The example in the change request was worked out by hand: its output must be what the first visible check expects.
for (const t of tasks) if (!t.spec.endsWith(` print\n\n${t.checks[0].expect}`)) throw new Error(`${t.id}: the ticket's example and visible check 1 differ: ${t.checks[0].expect}`);
const body = `// GENERATED by gen.mjs. Bad-data held-out set 12 (change requests); happy expects are what refs/<id>.py and refs/<id>.vow both\n// print. Checks with bad: true have no expect. Do not hand-edit.\n` +
  `export const BAD_TASKS = ${JSON.stringify(tasks, null, 2)};\n`;
writeFileSync(new URL('./tasks.js', import.meta.url).pathname, body);
for (const t of tasks) console.log(`${t.id.padEnd(17)} visible ${t.checks.length}  hidden happy ${t.hidden.filter((c) => !c.bad).length}  hidden bad ${t.hidden.filter((c) => c.bad).length}`);
