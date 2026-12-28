// The bad-input probe, run by `vow test` after the test blocks pass.
//
// Agents write to the ticket's happy path; a ticket rarely says what to do with a row that
// reads `12a`, a missing JSON field, or an empty file, so the program prints a normal-looking
// answer built from a default and nobody finds out. The probe takes the inputs the program's
// own tests already pass to run(args, stdin, files), corrupts one thing at a time, reruns the program,
// and reports every corrupted copy that still got a normal answer.
//
// It is only possible because the checker proves which programs are pure: a program whose
// effect set is empty cannot touch the network, files or the environment, so running it on
// dozens of made-up inputs is safe with no setup. A program whose only effect is fs is probed too: the
// files its tests used are held in memory (cli --memory-files), so it never opens or writes a real one.
// Programs that use net or env are not probed.
//
// Two filters keep it from asking about things that do not matter:
//  - a corruption whose output equals the uncorrupted output is dropped (the program never
//    used that value, e.g. a bad price on a row it skips);
//  - an input that some test already runs is dropped (a test that expects a normal answer
//    for it is the program's author saying a normal answer is right).

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ruleCorruptions } from './probe-rules.js';

const CLI = fileURLToPath(new URL('../cli.js', import.meta.url));
const LOUD = /error|invalid|bad|malformed|missing|cannot|can't|failed|expected|unexpected|not a number/i;
const MAX_CORRUPTIONS = 60;
const MAX_RULES = 40; // on top of those: copies that break a rule the data follows (probe-rules.js)
const CONCURRENCY = 6;
const TIMEOUT_MS = 8000;

const filesOf = (inp) => inp.files ?? {};
const key = (inp) => JSON.stringify([inp.args, inp.stdin, Object.entries(filesOf(inp)).sort(([a], [b]) => (a < b ? -1 : 1))]);
const size = (i) => i.args.join('').length + i.stdin.length + Object.values(filesOf(i)).join('').length;

// ---------- corruptions ----------

const isNum = (s) => /^-?\d+(\.\d+)?$/.test(s.trim());
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
const isStamp = (s) => /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s.trim());
const UNIT = /^(-?\d+(?:\.\d+)?)([a-z%]+)$/i; // 120ms, 3kg, 45%

// JSON: walk the document, one representative per path shape (orders[*].items[*].qty once).
function jsonCorruptions(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { return null; }
  if (doc === null || typeof doc !== 'object') return null;
  const out = [];
  const seen = new Set();
  const add = (what, value) => out.push({ what, text: typeof value === 'string' ? value : JSON.stringify(value) });
  const clone = () => JSON.parse(text);
  // set the value at path (list of keys) inside a fresh copy; undefined deletes it
  const at = (path, v) => {
    const d = clone();
    let o = d;
    for (const k of path.slice(0, -1)) o = o[k];
    const last = path[path.length - 1];
    if (v === undefined) { if (Array.isArray(o)) o.splice(last, 1); else delete o[last]; }
    else o[last] = v;
    return d;
  };
  const show = (path) => path.map(k => typeof k === 'number' ? `[${k}]` : `.${k}`).join('').replace(/^\./, '');

  if (Array.isArray(doc)) add('the top level is an object, not a list', {});
  else add('the top level is a list, not an object', [doc]);
  add('the JSON is cut off halfway', text.slice(0, Math.max(1, Math.floor(text.length / 2))));

  const walk = (v, path) => {
    const shape = path.map(k => typeof k === 'number' ? '*' : k).join('.');
    if (path.length && !seen.has(shape)) {
      seen.add(shape);
      const name = show(path);
      const inObject = typeof path[path.length - 1] === 'string';
      if (inObject) add(`${name} is missing`, at(path, undefined));
      add(`${name} is null`, at(path, null));
      if (typeof v === 'number') {
        add(`${name} is the text "12a"`, at(path, '12a'));
        add(`${name} is true`, at(path, true));
      } else if (typeof v === 'string') {
        add(`${name} is a number`, at(path, 7));
        if (isNum(v)) add(`${name} is "12a"`, at(path, '12a'));
        if (isDate(v)) add(`${name} is the impossible date 2026-02-30`, at(path, '2026-02-30'));
      } else if (typeof v === 'boolean') {
        add(`${name} is the text "yes"`, at(path, 'yes'));
      } else if (Array.isArray(v)) {
        if (v.length) add(`${name} is an empty list`, at(path, []));
        add(`${name} is an object, not a list`, at(path, {}));
      } else if (v && typeof v === 'object') {
        add(`${name} is a list, not an object`, at(path, []));
      }
    }
    if (Array.isArray(v)) {
      if (v.length) {
        if (!seen.has(shape + '.*elem')) {
          seen.add(shape + '.*elem');
          const list = show(path) || 'the list';
          add(`an element of ${list} is null`, at([...path, 0], null));
        }
        walk(v[0], [...path, 0]);
      }
    } else if (v && typeof v === 'object') {
      // the data's logic: two dates in one record trading places (a discharge before its admission,
      // an end before its start). Once per record shape.
      const dated = Object.keys(v).filter(k => typeof v[k] === 'string' && (isDate(v[k]) || isStamp(v[k])));
      if (dated.length > 1 && v[dated[0]] !== v[dated[1]] && !seen.has(shape + '.*swap')) {
        seen.add(shape + '.*swap');
        const d = clone();
        let o = d;
        for (const k of path) o = o[k];
        [o[dated[0]], o[dated[1]]] = [o[dated[1]], o[dated[0]]];
        const name = show(path) || 'the top level';
        add(`${name}: ${dated[0]} and ${dated[1]} swapped (${dated[1]} now comes first)`, d);
      }
      for (const k of Object.keys(v)) walk(v[k], [...path, k]);
    }
  };
  walk(doc, []);
  return out;
}

// Text: lines split into fields on commas (when most lines have one) or whitespace.
function textCorruptions(text) {
  const out = [];
  const add = (what, t, twin) => out.push({ what, text: t, twin }); // same twin: one mistake, reported once
  const nl = text.endsWith('\n');
  const lines = text.split('\n');
  if (nl) lines.pop();
  const join = (ls) => ls.join('\n') + (nl ? '\n' : '');
  const nonEmpty = lines.filter(l => l.trim());
  if (!nonEmpty.length) return out;

  add('the input is empty', '');
  const comma = nonEmpty.filter(l => l.includes(',')).length * 2 >= nonEmpty.length;
  const fieldsOf = (l) => comma ? l.split(',') : l.trim().split(/\s+/);
  const rebuild = (l, fs) => comma ? fs.join(',') : fs.join(' ');

  // a header is a first line with no number or date in it, above lines that have them
  const first = lines.findIndex(l => l.trim());
  const valued = (f) => isNum(f) || isDate(f) || isStamp(f); // a header names columns; data holds numbers or dates
  const hasHeader = nonEmpty.length > 1 && !fieldsOf(lines[first]).some(valued) && nonEmpty.slice(1).some(l => fieldsOf(l).some(valued));
  if (hasHeader) add('only the header line, no data', join([lines[first]]));
  const dataIdx = lines.findIndex((l, i) => l.trim() && !(hasHeader && i === first));
  if (dataIdx < 0) return out;
  const row = fieldsOf(lines[dataIdx]);
  const lineNo = dataIdx + 1;
  const withRow = (fs) => { const ls = [...lines]; ls[dataIdx] = rebuild(lines[dataIdx], fs); return join(ls); };

  row.forEach((f, i) => {
    const where = `line ${lineNo}, field ${i + 1} ("${f.trim()}")`;
    const set = (v) => withRow(row.map((x, j) => j === i ? v : x));
    if (isNum(f)) {
      add(`${where} is "12a"`, set('12a'));
      add(`${where} is empty`, set(''));
      add(`${where} is "NaN"`, set('NaN'));
      add(`${where} is "Infinity"`, set('Infinity'));
      if (comma && /\./.test(f)) add(`${where} uses a decimal comma`, set(f.replace('.', ',')));
    } else if (isDate(f)) {
      add(`${where} is the impossible date 2026-02-30`, set('2026-02-30'));
      add(`${where} is written 04/01/2026`, set('04/01/2026'));
    } else if (isStamp(f)) {
      add(`${where} has the impossible date 2026-02-30`, set('2026-02-30' + f.trim().slice(10)));
    } else if (UNIT.test(f.trim())) {
      const u = f.trim().match(UNIT)[2];
      add(`${where} is "12a${u}"`, set('12a' + u));
      add(`${where} has no number, just "${u}"`, set(u));
    } else if (f.trim()) {
      add(`${where} is empty`, set(''), `blank ${i}`);
    }
  });
  if (row.length > 1) add(`line ${lineNo} is missing its last field`, withRow(row.slice(0, -1)));
  add(`line ${lineNo} has an extra field`, withRow([...row, row[row.length - 1]]));

  if (comma) spreadsheetCorruptions(lines, hasHeader ? first : -1, isNum, (what, ls, twin) => add(what, join(ls), twin));

  // the data's logic, not its format: two lines trading places (an OUT before its IN), two numbers
  // in one line trading places (a reading below the previous one), two dates in one line trading
  // places (a discharge before its admission). Duplicated lines, repeated names
  // and reversed JSON lists were tried and dropped: correct reference programs accept them too.
  const data = lines.map((l, i) => i).filter(i => lines[i].trim() && !(hasHeader && i === first));
  const swap = (i, j) => { const ls = [...lines]; [ls[i], ls[j]] = [ls[j], ls[i]]; return join(ls); };
  const reorder = (what, t) => out.push({ what, text: t, reorder: true });
  if (data.length > 1) reorder(`lines ${data[0] + 1} and ${data[1] + 1} swapped`, swap(data[0], data[1]));
  if (data.length > 2) reorder(`lines ${data[data.length - 2] + 1} and ${data[data.length - 1] + 1} swapped`, swap(data[data.length - 2], data[data.length - 1]));
  // a log with several lines per thing (a ticket opened, then closed): break one thing's order
  const ev = comma ? null : eventLines(data.map(i => ({ i, fs: fieldsOf(lines[i]) })));
  if (ev) {
    const [a, b, z] = [ev.idx[0], ev.idx[1], ev.idx[ev.idx.length - 1]];
    const again = (i) => { const ls = [...lines]; ls.splice(i + 1, 0, lines[i]); return join(ls); };
    reorder(`lines ${a + 1} and ${b + 1} (both ${ev.id}) swapped`, swap(a, b));
    add(`line ${a + 1} (the first ${ev.id} line) appears twice`, again(a));
    add(`line ${z + 1} (the last ${ev.id} line) appears twice`, again(z));
  }
  // one line alone is usually fine, so it counts only when a result line disappears with it
  if (data.length > 1) out.push({ what: `only line ${lineNo}, no other data`, text: join(lines.slice(0, dataIdx + 1)), lost: true });
  const nums = row.map((f, i) => i).filter(i => isNum(row[i]));
  const dates = row.map((f, i) => i).filter(i => isDate(row[i]) || isStamp(row[i]));
  if (dates.length > 1 && row[dates[0]].trim() !== row[dates[1]].trim()) add(`line ${lineNo}: dates in fields ${dates[0] + 1} and ${dates[1] + 1} swapped (the later one now comes first)`, withRow(row.map((x, j) => j === dates[0] ? row[dates[1]] : j === dates[1] ? row[dates[0]] : x)));
  if (nums.length > 1 && row[nums[0]] !== row[nums[1]]) add(`line ${lineNo}: fields ${nums[0] + 1} and ${nums[1] + 1} swapped`, withRow(row.map((x, j) => j === nums[0] ? row[nums[1]] : j === nums[1] ? row[nums[0]] : x)));
  return out;
}

// What people and spreadsheets do to a table: 1,900 typed as a number, a space before a name, an
// export without its header line or with its columns in another order. Every line still splits
// into fields, so a program that reads by position goes on with the wrong ones.
function spreadsheetCorruptions(lines, head, isNum, add) {
  const cells = lines.map(l => l.replace(/\r$/, '').split(','));
  const width = cells.find((c, i) => i !== head && lines[i].trim()).length;
  const data = lines.map((l, i) => i).filter(i => i !== head && lines[i].trim());
  if (lines.some(l => l.includes('"')) || data.some(i => cells[i].length !== width)) return; // not one plain table
  const put = (i, fs) => lines.map((l, k) => k === i ? fs.join(',') + (l.endsWith('\r') ? '\r' : '') : l);
  const kind = (c) => data.every(i => isNum(cells[i][c])) ? 'number' : data.every(i => cells[i][c].trim() && !/^[-+]?\d/.test(cells[i][c].trim())) ? 'name' : null;
  const kinds = Array.from({ length: width }, (_, c) => kind(c));

  const n = kinds.indexOf('number');
  const whole = n < 0 ? undefined : data.find(i => /^\d{1,3}$/.test(cells[i][n].trim()));
  if (whole !== undefined) {
    const v = `1,${cells[whole][n].trim().padStart(3, '0')}`;
    add(`line ${whole + 1}, field ${n + 1} ("${cells[whole][n].trim()}") is written with a thousands comma, ${v}`, put(whole, cells[whole].map((x, c) => c === n ? v : x)));
  }
  // a name used twice, the second time with a space before it: two spellings of one thing. When no
  // name repeats, a name of nothing but spaces: the same missing trim() lets it through
  const again = (c) => kinds[c] !== 'name' ? undefined : data.find((k, at) => data.slice(0, at).some(j => cells[j][c] === cells[k][c]));
  const c1 = kinds.indexOf('name');
  if (c1 >= 0 && kinds.every((_, c) => again(c) === undefined)) {
    add(`line ${data[0] + 1}, field ${c1 + 1} ("${cells[data[0]][c1].trim()}") is only spaces`, put(data[0], cells[data[0]].map((x, k) => k === c1 ? '  ' : x)), `blank ${c1}`);
  }
  for (let c = 0; c < width; c++) {
    const i = again(c);
    if (i === undefined) continue;
    add(`line ${i + 1}, field ${c + 1} ("${cells[i][c].trim()}") has a space before it`, put(i, cells[i].map((x, k) => k === c ? ' ' + x : x)));
    break;
  }
  // a name used twice, the second time saved in one text encoding and read in another (ö as Ã¶)
  const garble = (v) => {
    const o = v.search(/[à-ÿ]/), at = o >= 0 ? o : v.search(/(?<=[a-z]{2})[aeiou](?=[a-z])/i);
    return at < 0 ? null : v.slice(0, at) + 'Ã' + (o >= 0 ? String.fromCharCode(v.charCodeAt(at) - 64) : '©') + v.slice(at + 1);
  };
  for (let c = 0; c < width; c++) {
    if (kinds[c] !== 'name') continue;
    const twice = data.filter((k, at) => data.slice(0, at).some(j => cells[j][c] === cells[k][c]) && isWord(cells[k][c]) && garble(cells[k][c]));
    const i = twice.find(k => /[à-ÿ]/.test(cells[k][c])) ?? twice[0];
    if (i === undefined) continue;
    const v = garble(cells[i][c]);
    add(`line ${i + 1}, field ${c + 1} ("${cells[i][c].trim()}") was read in the wrong text encoding, "${v.trim()}"`, put(i, cells[i].map((x, k) => k === c ? v : x)), 'garbled');
  }
  if (head < 0 || cells[head].length !== width) return;
  if (data.length > 1) add('the header line is missing', lines.filter((_, i) => i !== head));
  for (const k of ['number', 'name']) {
    const [a, b] = kinds.map((x, c) => x === k ? c : -1).filter(c => c >= 0);
    if (b === undefined) continue;
    add(`columns ${a + 1} and ${b + 1} (${cells[head][a].trim()}, ${cells[head][b].trim()}) are in the other order, header included`,
      lines.map((l, i) => l.trim() ? put(i, cells[i].map((x, c) => c === a ? cells[i][b] : c === b ? cells[i][a] : x))[i] : l));
    break;
  }
}

// A name written in letters, not a code: spaces, hyphens and apostrophes may join its words.
const isWord = (s) => /^[\p{L}][\p{L} '’-]*$/u.test(s.trim()) && /\p{L}{4}/u.test(s);

// Valid names a program may wrongly refuse: one name per name column of the tables in this input, with one
// letter changed everywhere it stands. `odd` has an accented letter there, or a space after it; `plain` an unaccented letter. A
// program that takes only the names it knows refuses both, which is right. One that takes `plain`
// and refuses `odd` turns real names away.
const CODES = /user|login|slug|code|\bid\b|key|url|mail|handle|sku|lang|currency/i;
function accentedNames(inp) {
  const out = [], seen = new Set(), all = [inp.stdin, ...Object.values(filesOf(inp))];
  for (const text of all) {
    const rows = text.split(/\r?\n/).filter(l => l.trim()).map(l => l.split(','));
    if (rows.length < 2 || rows[0].length < 2 || text.includes('"') || rows.some(c => c.length !== rows[0].length)) continue;
    for (let c = 0; c < rows[0].length; c++) {
      if (CODES.test(rows[0][c]) || !rows.slice(1).every(x => isWord(x[c]))) continue;
      // the last name in order, so that a sorted column stays sorted
      const v = rows.slice(1).map(x => x[c].trim()).filter(x => /[a-z]{3}/.test(x)).sort().at(-1);
      if (v === undefined || seen.has(v)) continue;
      seen.add(v);
      const vowel = v.search(/(?<=[a-z])[aeiou]/), at = vowel >= 0 ? vowel : v.search(/(?<=[a-z]{2})[a-z]/), old = v[at];
      const to = (ch) => {
        const w = v.slice(0, at) + ch + v.slice(at + 1);
        // whole cells only: "iron" must not change inside "heavy iron"
        const swap = (t) => t.split('\n').map(l => l.split(',').map(x => x.trim() === v ? x.replace(v, w) : x).join(',')).join('\n');
        return { w, input: { ...inp, args: inp.args.map(a => a === v ? w : a), stdin: swap(inp.stdin), ...(inp.files ? { files: Object.fromEntries(Object.entries(inp.files).map(([n, t]) => [n, swap(t)])) } : {}) } };
      };
      const plain = to(old === 'z' ? 'y' : 'z');
      out.push({ kind: 'accent', odd: to(/[aeiou]/.test(old) ? { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' }[old] : 'é'), plain });
      // and a name of two words, when every name in the column is one word
      if (rows.slice(1).every(x => !x[c].trim().includes(' '))) out.push({ kind: 'words', odd: to(old + ' '), plain });
    }
  }
  return out.slice(0, 12);
}

// In a log, the field that names the thing each line is about: not a value, shared by several
// lines, with the most distinct names. Returns its first repeated name and that name's lines.
// Lines that carry a measurement (12.5, 120ms) are readings, not events: two equal readings are
// fine, and correct programs accept them.
const isClock = (s) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(s.trim());
function eventLines(rows) {
  if (rows.some(r => r.fs.some(f => isNum(f) || UNIT.test(f)))) return null;
  let best = null;
  const width = Math.min(...rows.map(r => r.fs.length));
  for (let f = 0; f < width; f++) {
    if (rows.some(r => isDate(r.fs[f]) || isStamp(r.fs[f]) || isClock(r.fs[f]))) continue;
    const by = new Map();
    for (const r of rows) by.set(r.fs[f], [...(by.get(r.fs[f]) ?? []), r.i]);
    const rep = [...by].find(([, idx]) => idx.length > 1);
    if (rep && by.size > 1 && (!best || by.size > best.size)) best = { size: by.size, id: rep[0], idx: rep[1] };
  }
  return best;
}

// Every corruption of every slot of one input: each arg, then stdin, then each file.
function corruptionsOf(inp) {
  const out = [];
  const slots = [...inp.args.map((v, i) => ({ v, label: `argument ${i + 1}`, set: (t) => ({ ...inp, args: inp.args.map((x, j) => j === i ? t : x) }) })).filter(s => !(s.v in filesOf(inp))), // a file's name is not data
    { v: inp.stdin, label: 'standard input', set: (t) => ({ ...inp, stdin: t }) },
    ...Object.entries(filesOf(inp)).map(([name, v]) => ({ v, label: `file "${name}"`, set: (t) => ({ ...inp, files: { ...inp.files, [name]: t } }) }))];
  for (const s of slots) {
    if (!s.v.trim()) continue;
    const cs = jsonCorruptions(s.v) ?? (s.v.includes('\n') || s.v.includes(',') ? textCorruptions(s.v) : []);
    // a single plain value in an arg (a number, a date, a word)
    if (!cs.length && !s.v.includes('\n')) {
      if (isNum(s.v)) cs.push({ what: `is "12a"`, text: '12a' }, { what: 'is empty', text: '' });
      else if (isDate(s.v)) cs.push({ what: 'is the impossible date 2026-02-30', text: '2026-02-30' });
    }
    for (const c of cs) out.push({ what: `${s.label}: ${c.what}`, input: s.set(c.text), slot: s.label, reorder: !!c.reorder, lost: !!c.lost, twin: c.twin && `${s.label} ${c.twin}` });
  }
  const texts = slots.filter(s => s.v.trim());
  for (const c of ruleCorruptions(texts.map(s => ({ label: s.label, text: s.v })))) {
    out.push({ what: `${c.label}: ${c.what}`, input: texts.find(s => s.label === c.label).set(c.text), slot: c.label, rule: true, twin: c.twin });
  }
  return out;
}

// ---------- running ----------

function runOnce(file, inp) {
  return new Promise((resolve) => {
    const mem = !!inp.mem;
    const p = spawn(process.execPath, [CLI, '--sandbox', ...(mem ? ['--memory-files'] : []), file, ...inp.args], { stdio: ['pipe', 'pipe', 'pipe', ...(mem ? ['pipe', 'pipe'] : [])] });
    let stdout = '', stderr = '', done = false, writes = '';
    if (mem) {
      p.stdio[4].on('data', d => { writes += d; });
      p.stdio[3].on('error', () => {});
      p.stdio[3].end(JSON.stringify(filesOf(inp)));
    }
    const t = setTimeout(() => { if (!done) { p.kill('SIGKILL'); } }, TIMEOUT_MS);
    p.stdout.on('data', d => { stdout += d; });
    p.stderr.on('data', d => { stderr += d; });
    p.on('close', (code, signal) => { done = true; clearTimeout(t); 
      // what the program wrote to files is part of its answer: the last text of each one
      const last = new Map(writes.split('\n').filter(Boolean).map(l => JSON.parse(l)));
      for (const [name, text] of last) stdout += `[wrote ${name}]\n${text}${text.endsWith('\n') ? '' : '\n'}`;
      resolve({ code: signal ? 124 : code, stdout, stderr });
    });
    p.stdin.on('error', () => {});
    p.stdin.end(inp.stdin);
  });
}

const sameLines = (a, b) => a.split('\n').sort().join('\n') === b.split('\n').sort().join('\n');

// A result line whose first word is the program's own (longest, busiest, total: not a name from the
// input) that is gone, or holds "none" or a dash where its answer was: there was no answer to give.
const BLANK = /^(none|null|nan|n\/a|-+|infinity|-infinity)$/i;
function lostAnswer(base, r, inp) {
  const from = [...inp.args, inp.stdin, ...Object.values(filesOf(inp))].join(' ');
  const now = r.stdout.split('\n');
  const holed = (l) => /\S\s{2,}\S|\s$/.test(l); // "longest  0": the name printed as nothing
  return base.stdout.split('\n').some((was) => {
    const [label, ...rest] = was.trim().split(/\s+/);
    if (!rest.length || !/^[a-z]/i.test(label) || from.includes(label) || LOUD.test(was)) return false; // a gone error line is no loss
    const line = now.find(l => l.trim().split(/\s+/)[0] === label);
    return line === undefined || (holed(line) && !holed(was)) || line.trim().split(/\s+/).slice(1).some(w => BLANK.test(w));
  });
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

// A run is loud when it fails, writes to stderr, or prints an error-sounding line the
// uncorrupted run did not print (so a normal output line like "errors 1" does not count).
const failed = (r) => r.code !== 0 || r.stderr.trim() !== '';
const loud = (r, base) => {
  if (failed(r)) return true;
  const normal = new Set(base ? base.stdout.split('\n') : []);
  return r.stdout.split('\n').some(l => !normal.has(l) && LOUD.test(l));
};

// inputs: every { args, stdin, files } the passing tests gave run(...), recorded as they ran.
// Returns { skipped: reason } or { tried, silent: [{ what, input, output }] }.
export async function probe(file, inputs, effects) {
  const reach = [...effects.keys()].filter(c => c !== 'fs');
  if (reach.length) return { skipped: `this program uses ${reach.join(', ')}; the probe only runs programs that cannot reach the outside world` };
  const mem = effects.has('fs');
  if (!inputs.length || (mem && !inputs.some(i => Object.keys(filesOf(i)).length))) return { noRun: true, mem };
  if (mem) inputs = inputs.map(i => ({ ...i, mem }));
  const covered = new Set(inputs.map(key));

  // the base for corruption, per arg/stdin shape: the longest test input the program accepts
  // (an input it already rejects says nothing about bad input it lets through)
  const distinct = [...new Map(inputs.map(i => [key(i), i])).values()].slice(0, 12);
  const firstRuns = await pool(distinct, CONCURRENCY, (i) => runOnce(file, i));
  const byShape = new Map();
  distinct.forEach((inp, i) => {
    if (failed(firstRuns[i])) return;
    const shape = `${inp.args.length}:${inp.stdin ? 1 : 0}:${Object.keys(filesOf(inp)).length}`;
    if (!byShape.has(shape) || size(inp) > size(byShape.get(shape).inp)) byShape.set(shape, { inp, run: firstRuns[i] });
  });
  const bases = [...byShape.values()];

  const jobs = [], rules = [];
  const seenInputs = new Set();
  for (const b of bases) {
    for (const c of corruptionsOf(b.inp)) {
      const k = key(c.input);
      if (covered.has(k) || seenInputs.has(k)) continue;
      seenInputs.add(k);
      (c.rule ? rules : jobs).push({ ...c, base: b.run, from: b.inp });
    }
  }
  // several files can hold more corruptions than the limit: take them in turn, so none is left out
  if (mem && jobs.length > MAX_CORRUPTIONS) {
    const nth = new Map();
    for (const j of jobs) { const n = nth.get(j.slot) ?? 0; nth.set(j.slot, n + 1); j.turn = n; }
    jobs.sort((a, b) => a.turn - b.turn);
  }
  // (names in the wrong encoding come on top, at most 8, so they push nothing else out)
  const garbled = jobs.filter(j => j.twin?.endsWith(' garbled')).slice(0, 8);
  const chosen = [...rules.slice(0, MAX_RULES), ...jobs.filter(j => !j.twin?.endsWith(' garbled')).slice(0, MAX_CORRUPTIONS), ...garbled];
  const runs = await pool(chosen, CONCURRENCY, (j) => runOnce(file, j.input));
  const silent = [], twins = new Set();
  chosen.forEach((j, i) => {
    const r = runs[i];
    if (loud(r, j.base)) return;
    if (r.stdout === j.base.stdout) return; // the corrupted value never mattered
    // swapped lines that only reorder the output: the program treats each line on its own
    if (j.reorder && sameLines(r.stdout, j.base.stdout)) return;
    if (j.lost && !lostAnswer(j.base, r, j.from)) return;
    if (j.twin && twins.has(j.twin)) return;
    twins.add(j.twin);
    silent.push({ what: j.what, input: j.input, output: r.stdout, garbled: !!j.twin?.endsWith(' garbled') });
  });
  // the other way round: valid input written differently must get the same answer. Only one
  // variant is safe to call valid in every format: the last line with or without its line break.
  const refused = [];
  for (const b of bases) {
    const texts = [{ t: b.inp.stdin, label: 'standard input', set: (t) => ({ ...b.inp, stdin: t }) },
      ...Object.entries(filesOf(b.inp)).map(([name, t]) => ({ t, label: `file "${name}"`, set: (x) => ({ ...b.inp, files: { ...b.inp.files, [name]: x } }) }))];
    for (const { t, label, set } of texts) {
    if (!t.trim()) continue;
    const alt = set(t.endsWith('\n') ? t.replace(/\r?\n$/, '') : t + '\n');
    if (covered.has(key(alt))) continue;
    const r = await runOnce(file, alt);
    if (failed(r) || r.stdout !== b.run.stdout) refused.push({ what: t.endsWith('\n') ? `${label} without the line break after its last line` : `${label} with a line break after its last line`, input: alt, output: r.stdout + r.stderr, base: b.run.stdout });
    }
  }
  const accents = bases.flatMap(b => accentedNames(b.inp).map(n => ({ ...n, base: b.run }))).filter(n => !covered.has(key(n.odd.input)));
  const tried = await pool(accents, CONCURRENCY, async (n) => {
    const r = await runOnce(file, n.odd.input);
    return loud(r, n.base) && !loud(await runOnce(file, n.plain.input), n.base) ? r : null;
  });
  tried.forEach((r, i) => {
    const { kind, odd, plain } = accents[i];
    if (r && !refused.some(x => x.kind === kind)) refused.push({ kind, what: `the name "${odd.w}"`, plain: plain.w, input: odd.input, output: r.stdout + r.stderr });
  });
  const data = bases.some(b => [...b.inp.args, b.inp.stdin, ...Object.values(filesOf(b.inp))].some(t => /^\s*[[{]/.test(t) || (/\n.*\S/.test(t) && /\S[ ,\t]+\S/.test(t))));
  return { tried: chosen.length, silent, refused, data };
}

// ---------- the report ----------

const clip = (s, n = 70) => {
  const one = s.replace(/\n/g, '\\n');
  return one.length > n ? one.slice(0, n - 1) + '…' : one;
};
const vowStr = (s) => JSON.stringify(s);
// Printed under a pass when the input is a table, a log or JSON. A pass is easy to read as "bad data is handled". The probe only knows what the data shows.
const LIMITS = [
  '  The probe only breaks rules it can see in the test data. It cannot know the rules of the ticket\'s subject.',
  '  Before you finish, go through each file and each pair of files: which values could be well written and still',
  '  impossible (two entries that cannot both be true, more items taken than were in stock, a step out of order, a',
  '  limit passed)?',
  '  Stop with an error for each one, and only for what cannot be true: an overdrawn account, a loss, a refund, a tie',
  '  or an unusually large value can be real, so print it.',
].join('\n');
// The last line of a failing report. Agents that saw the flags and left them (bad8 d12, d13, d15)
// stopped because the task's own checker had passed, under a summary reading "1 test, 1 passed".
const verdict = (n) => [
  '  Another checker that passes does not settle this: checks written from a ticket rarely include bad input.',
  `✗ vow test FAILED: the tests pass, the probe does not. ${n === 1 ? 'The input above is' : `The ${n} inputs above are`} still open, so the program is not finished.`,
];

export function formatProbe(res) {
  if (res.skipped) return { text: `probe: skipped (${res.skipped})`, code: 0 };
  if (res.noRun && res.mem) return { text: 'probe: no test gives the program its files, so bad input was not tried. Add a test per ticket example, with each file\'s name and text: expectEq(run(["data.csv"], "", {"data.csv": "file text\\n"}), "expected output\\n")', code: 0 };
  if (res.noRun) return { text: 'probe: no test runs the whole program, so bad input was not tried. Add a test per ticket example: expectEq(run(["arg"], "stdin text"), "expected output\\n")', code: 0 };
  if (!res.tried) return { text: '', code: 0 }; // the test inputs are empty: nothing to corrupt
  const ref = (res.refused ?? []).flatMap(x => x.plain ? [`✗ probe: a real name was refused: ${x.what} stops the program, "${x.plain}" does not`,
    `    printed:  ${clip(x.output) || '(nothing)'}`,
    ...(x.kind === 'words' ? ['  A name can be two words (forêt noire, Mill Lane): allow single spaces inside it, matches(s, `^\\p{L}+( \\p{L}+)*$`).']
      : ['  Names have letters outside a to z (forêt, Müller, 山田). Test for a letter with \\p{L}, for lower case with s == lower(s):', '  matches(s, `^\\p{L}+( \\p{L}+)*$`).']),
    '  If the ticket rules this name out, add a test that runs this input and expects the error.'] : [`✗ probe: valid input written another way got a different answer: ${x.what}`,
    `    expected: ${clip(x.base)}`, `    printed:  ${clip(x.output) || '(nothing)'}`,
    '  Many exports and editors leave the last line without a line break, or add one. Both are the same data:',
    '  split the text into lines and ignore one empty last line, so both give the same answer.']);
  if (ref.length && !res.silent.length) return { text: [...ref, ...verdict(res.refused.length)].join('\n'), code: 1 };
  if (!res.silent.length) return { text: `probe: ${res.tried} corrupted ${res.tried === 1 ? 'copy' : 'copies'} of the test input, no silent answers ✓${res.data ? '\n' + LIMITS : ''}`, code: 0 };
  const n = res.silent.length;
  const lines = [`✗ probe: ${n} of ${res.tried} corrupted copies of the test input still printed a normal answer (exit 0, no error):`];
  for (const s of res.silent.slice(0, 12)) lines.push(`    • ${s.what}\n        printed: ${clip(s.output) || '(nothing)'}`);
  if (n > 12) lines.push(`    … and ${n - 12} more`);
  const ex = res.silent.map(x => x.input).sort((a, b) => size(a) - size(b))[0];
  lines.push(
    ...(res.silent.some(x => x.garbled) ? ['  Text read in the wrong encoding: stop when matches(text, `\\u{FFFD}|[\\u{C2}\\u{C3}][\\u{80}-\\u{BF}]`). Correct accents (ö, Ã) pass it.'] : []),
    '  A normal-looking answer built from bad data hides the problem from whoever reads the output.',
    '  A ticket that says nothing about input like this is not permission to answer it: it is exactly the',
    '  case to stop on. Likely fix: stop with an error. Parse with a',
    '  function that returns a Result and use ? at the top level (it ends the program with "error: ..." and',
    '  exit 1), or eprint the reason and exit(1). For an empty list, there is no max, min, best or average.',
    '  If a normal answer really is right for one of these, add a test that expects it, e.g.',
    `    test "accepts this" { expectEq(run([${ex.args.map(vowStr).join(', ')}], ${vowStr(ex.stdin)}${Object.keys(filesOf(ex)).length ? `, {${Object.entries(filesOf(ex)).map(([n, t]) => `${vowStr(n)}: ${vowStr(t)}`).join(', ')}}` : ''}), "...") }`,
    '  and the probe stops asking about that input.',
    ...verdict(n + (res.refused ?? []).length),
  );
  return { text: [...ref, ...lines].join('\n'), code: 1 };
}
