// The probe's second kind of corruption: data whose format is right and whose meaning is wrong.
//
// Nobody tells the probe what a ticket's data means, so it learns rules from the test input: every
// value of a column names a row of another table, good + burnt = baked in every row, every ship
// "moors" before it "leaves". It then breaks one rule at a time. A rule is only used when the whole
// input obeys it and there are enough rows for that to be more than luck.

const isNum = (v) => typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()));
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim());
const isStamp = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}.*)?$/.test(v.trim());
const isClock = (v) => typeof v === 'string' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(v.trim());
const isName = (v) => typeof v === 'string' && v.trim() !== '' && !isNum(v) && !isStamp(v) && !isClock(v);
const ID = /(^|[_\s-])(id|code|sku|key|ref)$|[a-z]Id$/; // a column whose name says it identifies the row
const SIGNED = /temp|balance|delta|change|diff|offset|lat|lon|adjust|net|profit|margin|refund/i; // may be below zero
const KEY = '(name)';

const decimals = (v) => (String(v).trim().split('.')[1] ?? '').length;
const like = (old, n) => typeof old === 'number' ? n : n.toFixed(decimals(old)); // keep the way it was written
const eq = (a, b) => Math.abs(a - b) < 1e-9;

// ---------- tables ----------
// { slot, name, cols, rows: [{ at, vals }], set(i, changes) -> text, dup(i, changes, before) -> text | null,
//   drop(i) -> text | null, log }

function jsonTables(doc, text, slot) {
  const byShape = new Map();
  const put = (shape, name, row) => {
    if (!byShape.has(shape)) byShape.set(shape, { name, rows: [] });
    byShape.get(shape).rows.push(row);
  };
  const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const scalars = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && typeof v !== 'object'));
  const walk = (v, path, shape, label) => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        if (plain(x)) put(shape, label, { at: `${label}[${i}]`, path: [...path, i], kind: 'item', vals: scalars(x) });
        else if (typeof x === 'string') put(shape, label, { at: `${label}[${i}]`, path: [...path, i], kind: 'text', vals: { value: x } });
        walk(x, [...path, i], shape + '.*', label);
      });
    } else if (plain(v)) {
      const es = Object.entries(v);
      // an object used as a map: names on the left, records of one shape on the right
      const sig = (o) => Object.keys(o).sort().join();
      const map = es.length > 1 && es.every(([, x]) => plain(x)) && new Set(es.map(([, x]) => sig(x))).size === 1;
      const pairs = es.length > 1 && es.every(([, x]) => typeof x === 'number');
      for (const [k, x] of es) {
        const l = label ? `${label}.${k}` : k;
        if (map) put(shape + '.{}', label || 'the top level', { at: l, path: [...path, k], kind: 'entry', vals: { [KEY]: k, ...scalars(x) } });
        else if (pairs) put(shape + '.{}', label || 'the top level', { at: l, path: [...path, k], kind: 'pair', vals: { [KEY]: k, value: x } });
        walk(x, [...path, k], map ? shape + '.{}.*' : `${shape}.${k}`, map ? label || 'the top level' : l);
      }
    }
  };
  walk(doc, [], '', '');
  const parent = (d, path) => path.slice(0, -1).reduce((o, k) => o[k], d);
  return [...byShape.values()].map(({ name, rows }) => {
    const write = (d, row, changes) => {
      const last = row.path[row.path.length - 1];
      const o = parent(d, row.path);
      if (row.kind === 'text') { o[last] = changes.value; return; }
      if (KEY in changes) { // rename one entry, keeping its place
        const es = Object.entries(o).map(([k, v]) => [k === last ? changes[KEY] : k, v]);
        for (const k of Object.keys(o)) delete o[k];
        for (const [k, v] of es) o[k] = v;
      }
      for (const [c, v] of Object.entries(changes)) if (c !== KEY) { if (row.kind === 'pair') o[changes[KEY] ?? last] = v; else o[changes[KEY] ?? last][c] = v; }
    };
    return {
      slot, name, log: false, rows,
      many: new Set(rows.map(r => JSON.stringify(r.path.slice(0, -1)))).size > 1,
      cols: Object.keys(rows[0].vals).filter(c => rows.every(r => c in r.vals)),
      set: (i, changes) => { const d = JSON.parse(text); write(d, rows[i], changes); return JSON.stringify(d); },
      dup: (i, changes, before) => {
        if (rows[i].kind !== 'item') return null;
        const d = JSON.parse(text); const list = parent(d, rows[i].path);
        const copy = { ...structuredClone(list[rows[i].path.at(-1)]), ...changes };
        if (before) list.unshift(copy); else list.push(copy);
        return JSON.stringify(d);
      },
      drop: () => null,
    };
  });
}

function textTables(text, slot) {
  if (text.includes('"')) return []; // quoted fields: splitting on commas would cut them
  const nl = text.endsWith('\n');
  const lines = text.split('\n');
  if (nl) lines.pop();
  const cr = lines[0]?.endsWith('\r') ? '\r' : '';
  const bare = lines.map(l => l.replace(/\r$/, ''));
  const join = (ls) => ls.map(l => l + cr).join('\n') + (nl ? '\n' : '');
  const used = bare.map((l, i) => i).filter(i => bare[i].trim());
  if (used.length < 2) return [];
  const comma = used.filter(i => bare[i].includes(',')).length * 2 >= used.length;
  const split = (l) => comma ? l.split(',') : l.trim().split(/\s+/);
  const glue = (fs) => fs.join(comma ? ',' : ' ');
  const valued = (f) => isNum(f) || isStamp(f) || isClock(f);
  const head = split(bare[used[0]]);
  const header = !head.some(valued) && new Set(head).size === head.length && used.slice(1).some(i => split(bare[i]).some(valued)) && (comma || used.slice(1).every(i => split(bare[i]).length === head.length));
  const byWidth = new Map();
  for (const i of used.slice(header ? 1 : 0)) {
    const fs = split(bare[i]);
    byWidth.set(fs.length, [...(byWidth.get(fs.length) ?? []), { i, fs }]);
  }
  return [...byWidth].map(([w, rs]) => {
    const cols = Array.from({ length: w }, (_, c) => header && head.length === w ? head[c].trim() : `field ${c + 1}`);
    const rows = rs.map(({ i, fs }) => ({ at: `line ${i + 1}`, line: i, fs, vals: Object.fromEntries(fs.map((f, c) => [cols[c], f])) }));
    const changed = (r, ch) => glue(r.fs.map((f, c) => cols[c] in ch ? ch[cols[c]] : f));
    return {
      slot, name: '', cols, rows, log: !comma && !header,
      set: (k, ch) => join(bare.map((l, i) => i === rows[k].line ? changed(rows[k], ch) : l)),
      dup: (k, ch, before) => { const ls = [...bare]; ls.splice(before ? rows[0].line : used.at(-1) + 1, 0, changed(rows[k], ch)); return join(ls); },
      drop: (k) => join(bare.filter((_, i) => i !== rows[k].line)),
    };
  });
}

function tablesOf(text, slot) {
  let doc;
  try { doc = JSON.parse(text); } catch { return textTables(text, slot); }
  return doc !== null && typeof doc === 'object' ? jsonTables(doc, text, slot).filter(t => t.rows.length) : [];
}

// ---------- the rules ----------

// slots: [{ label, text }]. Returns [{ label, what, text, twin }]: the changed text of that
// slot; two copies with the same twin show the same mistake, and one report of it is enough.
export function ruleCorruptions(slots) {
  const tables = slots.flatMap(s => tablesOf(s.text, s.label));
  const out = [];
  const add = (t, what, text, twin) => { if (text != null) out.push({ label: t.slot, what, text, twin }); };
  const col = (t, c) => t.rows.map(r => r.vals[c]);
  const named = (t, c) => c === KEY ? 'the name' : c === 'value' && t.name ? `an entry of ${t.name}` : c;
  const place = (t) => t.name ? `${t.slot}, ${t.name}` : t.slot;
  const unique = (t, c) => new Set(col(t, c).map(String)).size === t.rows.length;

  // joins: every value of T.c is a value of U.k, and U.k is different in every row
  const joins = [];
  for (const u of tables) {
    if (u.rows.length < 2) continue;
    for (const k of u.cols) {
      if (!unique(u, k) || !(col(u, k).every(isName) || (ID.test(k) && !col(u, k).some(isStamp)))) continue;
      const at = new Map(u.rows.map((r, i) => [String(r.vals[k]).trim(), i]));
      for (const t of tables) for (const c of t.cols) {
        if (t === u) continue;
        const vs = col(t, c);
        if (new Set(vs.map(String)).size < 2 || !(vs.every(isName) || c === k) || !vs.every(v => at.has(String(v).trim()))) continue;
        joins.push({ t, c, u, k, to: vs.map(v => at.get(String(v).trim())) });
      }
    }
  }

  // 1. a name no other table knows
  for (const { t, c, u, k } of joins) {
    const old = t.rows[0].vals[c];
    const unknown = typeof old === 'number' ? 99999 : isNum(old) ? '99999' : `${String(old).trim()}x`;
    add(t, `${t.rows[0].at}: ${named(t, c)} is "${unknown}", which is not in ${place(u)}`, t.set(0, { [c]: unknown }));
  }

  // 2. one key on two rows that disagree. Only where the column is a key: other rows point at it,
  // or its name says so (order_id). A name that merely never repeats may well repeat.
  const keyed = new Map();
  for (const { u, k } of joins) keyed.set(u, k);
  for (const t of tables) if (!keyed.has(t) && t.rows.length > 1 && !t.log) { const k = t.cols.find(c => ID.test(c) && unique(t, c)); if (k) keyed.set(t, k); }
  for (const [t, k] of keyed) {
    if (t.log || t.many) continue; // t.many: rows of several lists (each order's items), where a name may come back
    const other = t.cols.filter(c => c !== k);
    const c = other.find(c => col(t, c).every(isNum)) ?? other.find(c => col(t, c).every(isName) && col(t, c).some(v => v !== t.rows[0].vals[c]));
    if (!c) continue;
    const old = t.rows[0].vals[c];
    const now = isNum(old) ? like(old, Number(old) + 1) : col(t, c).find(v => v !== old);
    const what = (where) => `a second "${t.rows[0].vals[k]}" ${where} with another ${c} (${now}, was ${old})`;
    add(t, what(t.name ? `at the end of ${t.name}` : 'on the last line'), t.dup(0, { [c]: now }, false), `${t.slot} ${t.name} ${k}`);
    add(t, what(t.name ? `at the start of ${t.name}` : 'above the first'), t.dup(0, { [c]: now }, true), `${t.slot} ${t.name} ${k}`);
  }

  for (const t of tables) {
    const nums = t.cols.filter(c => col(t, c).every(isNum) && !ID.test(c));
    // 3. a number below zero in a column that has none
    if (t.rows.length > 1) for (const c of nums) {
      const i = t.rows.findIndex(r => Number(r.vals[c]) > 0);
      if (i < 0 || SIGNED.test(c) || col(t, c).some(v => Number(v) < 0)) continue;
      const v = t.rows[i].vals[c];
      add(t, `${t.rows[i].at}: ${named(t, c)} is ${like(v, -Number(v))}, below zero`, t.set(i, { [c]: like(v, -Number(v)) }));
    }
    // 4. arithmetic that holds in every row: a = b + c, a = b * c
    if (t.rows.length > 2) {
      const N = Object.fromEntries(nums.map(c => [c, col(t, c).map(Number)]));
      const seen = new Set();
      for (const a of nums) for (const [i, b] of nums.entries()) for (const c of nums.slice(i + 1)) {
        if (a === b || a === c || seen.has(a)) continue;
        const holds = (f) => N[a].every((v, r) => eq(v, f(N[b][r], N[c][r])));
        const varied = new Set(N[a]).size > 1 && N[b].some(v => v !== 0) && N[c].some(v => v !== 0);
        const times = N[b].some(v => v !== 1) && N[c].some(v => v !== 1);
        const op = varied && holds((x, y) => x + y) ? '+' : varied && times && holds((x, y) => x * y) ? '*' : null;
        if (!op) continue;
        seen.add(a);
        const v = t.rows[0].vals[a];
        add(t, `${t.rows[0].at}: ${a} is ${like(v, Number(v) + 1)}, but ${a} = ${b} ${op} ${c} everywhere else`, t.set(0, { [a]: like(v, Number(v) + 1) }));
      }
    }
  }

  // 5. a row and the row it points at: the same column on both sides, or a date inside a period
  for (const { t, c, u, k, to } of joins) {
    const pairs = t.rows.map((r, i) => [r.vals, u.rows[to[i]].vals]);
    for (const x of t.cols) {
      if (x === c) continue;
      if (u.cols.includes(x) && x !== k && pairs.every(([a, b]) => String(a[x]) === String(b[x]))) {
        const old = t.rows[0].vals[x];
        const now = isNum(old) ? like(old, Number(old) + 1) : isName(old) ? [...col(t, x), ...col(u, x)].find(v => v !== old) : undefined;
        if (now !== undefined) add(t, `${t.rows[0].at}: ${x} is ${now}, but ${place(u)} says ${old} for "${t.rows[0].vals[c]}"`, t.set(0, { [x]: now }));
      }
      if (pairs.length > 1 && pairs.every(([a]) => isDate(a[x]))) {
        const ds = u.cols.filter(d => col(u, d).every(isDate));
        for (const s of ds) for (const e of ds) {
          if (s === e || !col(u, s).every((v, i) => v <= u.rows[i].vals[e]) || !pairs.every(([a, b]) => b[s] <= a[x] && a[x] <= b[e])) continue;
          const late = new Date(Date.parse(u.rows[to[0]].vals[e]) + 40 * 86400000).toISOString().slice(0, 10);
          add(t, `${t.rows[0].at}: ${x} is ${late}, 40 days after the ${e} of "${t.rows[0].vals[c]}" in ${place(u)}`, t.set(0, { [x]: late }));
        }
      }
    }
  }

  // 6. a log where each thing starts with the same word (arrives, then leaves): the start is
  // missing, or comes twice. Two things must show the whole pattern: a web log's GET /a, GET /b is no pattern.
  for (const t of tables) {
    if (!t.log || t.rows.length < 4) continue;
    const words = t.cols.filter(c => col(t, c).every(isName));
    let best = null;
    for (const verb of words) for (const id of words) {
      if (verb === id || new Set(col(t, verb)).size < 2) continue;
      const by = new Map();
      t.rows.forEach((r, i) => by.set(r.vals[id], [...(by.get(r.vals[id]) ?? []), i]));
      const seqs = [...by.values()].map(ix => ix.map(i => t.rows[i].vals[verb]));
      if (by.size < 2 || by.size < new Set(col(t, verb)).size || seqs.filter(s => s.length > 1).length < 2 || new Set(seqs.map(s => s[0])).size > 1 || seqs.some(s => s.some((v, i) => i && v === s[i - 1]))) continue;
      const rep = [...by].find(([, ix]) => ix.length > 1);
      if (rep && (!best || by.size > best.size)) best = { size: by.size, verb, name: rep[0], ix: rep[1] };
    }
    if (!best) continue;
    const [a, b] = best.ix;
    const [first, next] = [t.rows[a].vals[best.verb], t.rows[b].vals[best.verb]];
    add(t, `${t.rows[a].at} is gone, so ${best.name} has "${next}" with no "${first}" before it`, t.drop(a));
    add(t, `${t.rows[b].at}: ${best.name} has "${first}" twice in a row, no "${next}" between`, t.set(b, { [best.verb]: first }));
  }
  return out;
}
