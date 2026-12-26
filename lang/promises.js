// Tries inputs against every promise (`ensures`) of a program, without running the program.
// The prover (lang/prove.js) speaks only when it is certain, so a broken promise it could not
// decide used to pass `vow --check` in silence. This step calls each fn that makes a promise
// with small inputs its `expects` allow, smallest first, and reports the first one that breaks it.
// What is left is reported as what it is: proven, held on the inputs tried, or not tried.
//
// Only a fn's own broken `ensures` counts. An input that traps, runs too long or breaks another
// fn's contract gives no verdict. The same program always gets the same inputs.

import { VowError, nodeLoc } from './diagnostics.js';
import { createRun, display } from './interp.js';

const MAX_VALID = 300;      // inputs that satisfy expects, per fn
const MAX_TRIES = 4000;     // inputs made, per fn (most fail a narrow expects)
const CALL_STEPS = 20_000;  // one call
const FN_STEPS = 400_000;   // all calls of one fn
const FN_MS = 300, ALL_MS = 1500;

// builtins whose answer comes from outside the arguments, or that act on the outside
const OUTSIDE = new Set(['readFile', 'writeFile', 'appendFile', 'httpGet', 'httpRequest', 'readLine', 'readAll', 'args', 'env', 'serve', 'exit', 'now', 'random', 'randomInt']);

function walk(node, visit) {
  if (node == null || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) walk(n, visit); return; }
  if (node.t && visit(node) === false) return;
  for (const k of Object.keys(node)) if (k !== 'mod' && k !== 'pos') walk(node[k], visit);
}

// ---------- which fns can be called on their own ----------

function outsideReason(decl, fns, topNames) {
  const seen = new Set([decl.name]), todo = [decl];
  while (todo.length) {
    const f = todo.pop();
    const local = new Set(f.params.map(p => p.name));
    walk(f.body, (n) => {
      if (n.t === 'Let') local.add(n.name);
      if (n.binder) local.add(n.binder);
      if (n.t === 'Fn') local.add(n.name);
      if (n.t === 'Lambda' || n.t === 'Fn') for (const p of n.params) local.add(p.name ?? p);
      if (n.t === 'Match') for (const a of n.arms) if (a.binder) local.add(a.binder);
    });
    let why = null;
    walk([f.body, f.expects, f.ensures], (n) => {
      const name = n.t === 'Call' ? n.callee : n.t === 'Ident' ? n.name : null;
      if (why || name == null || local.has(name)) return;
      if (fns.has(name)) { if (!seen.has(name)) { seen.add(name); todo.push(fns.get(name)); } }
      else if (topNames.has(name)) why = `it uses the top-level variable ${name}`;
      else if (n.t === 'Call' && OUTSIDE.has(name)) why = `it uses ${name}()`;
    });
    if (why) return why;
  }
  return null;
}

// ---------- values ----------

function constants(decl) {
  const nums = new Set(), strs = new Set();
  walk([decl.body, decl.expects, decl.ensures], (n) => {
    if (n.t === 'Num' && Math.abs(n.value) <= 1e9) nums.add(n.value);
    if (n.t === 'Str' && n.value.length <= 40) strs.add(n.value);
    if (n.t === 'Match') for (const a of n.arms) {
      if (typeof a.value === 'number') nums.add(a.value);
      if (typeof a.value === 'string') strs.add(a.value);
    }
  });
  return { nums: [...nums].slice(0, 12), strs: [...strs].slice(0, 12) };
}

// fixed pseudo-random whole numbers below n: the same program always gets the same inputs
const lcg = (r) => (n) => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return Math.floor((r / 4294967296) * n); };
const uniq = (xs) => [...new Set(xs)];

// sample values of a type, simplest first; null when a value of this type can't be made up
function samples(shape, consts, depth = 0) {
  if (!shape) return null;
  switch (shape.k) {
    case 'num': return uniq([0, 1, 2, -1, ...consts.nums.flatMap(c => [c, c + 1, c - 1]), 3, 5, 10, -2, 7, -10, 100, -100, 1000, 0.5, 1.5, -0.5, 0.1]);
    case 'str': return uniq(['', 'a', 'b', ...consts.strs, 'ab', 'abc', 'ba', '0', '12', '-1', 'A', ' ', 'a b', 'aa', 'é', 'abcdef', 'hello world',
      // one character past every length the fn mentions
      ...consts.nums.filter(c => Number.isInteger(c) && c > 0 && c <= 500).map(c => 'a'.repeat(c + 1))]);
    case 'bool': return [false, true];
    case 'list': {
      const e = samples(shape.el, consts, depth + 1);
      if (!e) return [[]];
      const [a, b = a, c = b, d = c] = e;
      const out = [[], ...e.slice(0, 8).map(x => [x]), [a, b], [b, a], [b, b], [d, c], [d, d], [c, b, a], [a, b, c], [b, d, b], [d, a, d], e.slice(0, 6), e.slice(0, 6).reverse()];
      if (!depth) { // and a spread of mixed ones, always the same
        const rnd = lcg(777);
        for (let i = 0; i < 80; i++) out.push(Array.from({ length: 2 + rnd(5) }, () => e[rnd(e.length)]));
      }
      return out;
    }
    case 'map': {
      const e = samples(shape.val, consts, depth + 1);
      if (!e) return [new Map()];
      const [a, b = a, c = b] = e, ks = uniq(['a', 'b', ...consts.strs]).slice(0, 4);
      return [new Map(), new Map([['a', a]]), new Map([['a', b]]), new Map([['a', b], ['b', c]]), ...ks.slice(2).map(k => new Map([[k, b]])), new Map(ks.map((k, i) => [k, e[i % e.length]]))];
    }
    case 'struct': {
      const fields = shape.fields.map(([, s]) => samples(s, consts, depth + 1));
      if (fields.some(f => !f)) return null;
      const out = [];
      for (const ix of tuples(fields.map(f => f.length), depth ? 12 : 200)) {
        out.push({ __struct: shape.name, fields: new Map(shape.fields.map(([n], i) => [n, fields[i][ix[i]]])) });
      }
      return out;
    }
    case 'result': {
      const o = samples(shape.ok, consts, depth + 1), e = samples(shape.err, consts, depth + 1);
      if (!o && !e) return null;
      return [...(o ?? []).slice(0, 5).map(val => ({ tag: 'ok', val })), ...(e ?? []).slice(0, 3).map(val => ({ tag: 'err', val }))];
    }
    default: return null;
  }
}

// index tuples, smallest total first (so the first input that fails is a simple one), then
// fixed pseudo-random ones for the combinations that order would reach too late
function* tuples(lens, limit) {
  if (lens.some(n => n === 0)) return;
  if (!lens.length) { yield []; return; }
  const seen = new Set();
  const ordered = Math.ceil(limit / 2);
  const total = lens.reduce((a, n) => a * n, 1);
  const maxSum = lens.reduce((a, n) => a + n - 1, 0);
  function* withSum(i, sum) {
    if (i === lens.length - 1) { if (sum < lens[i]) yield [sum]; return; }
    for (let v = 0; v <= Math.min(sum, lens[i] - 1); v++) for (const rest of withSum(i + 1, sum - v)) yield [v, ...rest];
  }
  for (let s = 0; s <= maxSum && seen.size < ordered; s++) {
    for (const t of withSum(0, s)) {
      if (seen.size >= ordered) break;
      seen.add(t.join()); yield t;
    }
  }
  const rnd = lcg(12345);
  for (let k = 0; k < limit * 2 && seen.size < Math.min(limit, total); k++) {
    const t = lens.map(rnd), key = t.join();
    if (!seen.has(key)) { seen.add(key); yield t; }
  }
}

// ---------- the search ----------

// promises: [{ fn, cond, proven }] from prove(); shapes: fn node -> parameter types (check()).
// Resolves to { proven: [p], held: [{ ...p, tried }], open: [{ ...p, why }], broken: VowError | null }.
export async function tryPromises(src, ast, { promises, shapes }) {
  const res = { proven: [], held: [], open: [], broken: null };
  if (!promises.length) return res;
  const fns = new Map(), topNames = new Set();
  for (const s of ast.stmts) if (s.t === 'Fn') fns.set(s.name, s);
  walk(ast.stmts.filter(s => s.t !== 'Fn' && s.t !== 'Test' && s.t !== 'Struct'), (n) => {
    if (n.t === 'Fn' || n.t === 'Lambda') return false;
    if (n.t === 'Let') topNames.add(n.name);
    if (n.binder) topNames.add(n.binder);
  });
  const rt = createRun(src, ast, { maxSteps: CALL_STEPS, stepYields: false, out: () => {}, err: () => {} });
  rt.ready();
  const began = Date.now();

  const byFn = new Map();
  for (const p of promises) byFn.set(p.fn, [...(byFn.get(p.fn) ?? []), p]);
  for (const [fn, all] of byFn) {
    for (const p of all) if (p.proven) res.proven.push(p);
    const left = all.filter(p => !p.proven);
    if (!left.length) continue;
    const notTried = (why) => { for (const p of left) res.open.push({ ...p, why }); };
    const why = outsideReason(fn, fns, topNames);
    if (why) { notTried(why); continue; }
    const consts = constants(fn);
    const pools = (shapes.get(fn) ?? []).map(s => samples(s, consts));
    const odd = pools.findIndex(v => !v);
    if (odd >= 0) { notTried(`Vow can't make up a value for ${fn.params[odd].name}`); continue; }

    let tried = 0, steps = 0;
    const start = Date.now();
    for (const ix of tuples(pools.map(v => v.length), MAX_TRIES)) {
      if (tried >= MAX_VALID || steps > FN_STEPS || Date.now() - start > FN_MS || Date.now() - began > ALL_MS) break;
      const args = structuredClone(ix.map((n, i) => pools[i][n])); // the fn may change what it is given
      const shown = fn.params.map((p, i) => `${p.name} = ${display(args[i], 1)}`).join(', ');
      rt.state.broken = null;
      try { await rt.invoke({ fn }, args); tried++; }
      catch (e) {
        const b = rt.state.broken;
        if (e instanceof VowError && b && b.fn === fn && b.outer) {
          res.broken = brokenPromise(src, fn, b, shown);
          return res;
        }
        // anything else (its own expects says no, a trap, too many steps): no verdict
      }
      steps += rt.state.steps;
    }
    if (tried) for (const p of left) res.held.push({ ...p, tried });
    else notTried('no input Vow tried got through it');
  }
  return res;
}

const clause = (src, c) => src.slice(c.start, c.end).replace(/\s+/g, ' ').trim();

function brokenPromise(src, fn, b, shown) {
  return new VowError({
    kind: 'ContractError', title: `fn ${fn.name} can break its own promise`, ...nodeLoc(src, b.cond),
    detail: `fn ${fn.name} declares:  ensures ${clause(src, b.cond)}\nbut ${shown ? `with ${shown} ` : ''}it returns ${b.result}.\nVow found this by trying inputs${fn.expects.length ? " that the fn's expects allows" : ''}; the program itself was not run.`,
    fix: fn.expects.length
      ? `fix the body of fn ${fn.name}, or tighten its expects if it must never be called like this.`
      : `fix the body of fn ${fn.name}, or add an expects clause if it must never be called like this.`,
  });
}

// the lines under "✓ type-checks": what is known about each promise, in plain words
export function formatPromises(src, res) {
  const out = [];
  const n = (k) => `${k} promise${k === 1 ? '' : 's'}`;
  const list = (ps, note) => {
    for (const p of ps.slice(0, 8)) {
      const at = nodeLoc(src, p.cond);
      out.push(`    fn ${p.fn.name} (${at.file ? at.file + ', ' : ''}line ${at.line}): ensures ${clause(src, p.cond)}${note(p)}`);
    }
    if (ps.length > 8) out.push(`    and ${ps.length - 8} more`);
  };
  if (res.proven.length) out.push(`  ${n(res.proven.length)} proven: no input can break ${res.proven.length === 1 ? 'it' : 'them'}`);
  if (res.held.length) {
    out.push(`  ${n(res.held.length)} NOT proven, but held on every input Vow tried:`);
    list(res.held, p => ` (${p.tried} input${p.tried === 1 ? '' : 's'})`);
  }
  if (res.open.length) {
    out.push(`  ${n(res.open.length)} NOT proven and NOT tried, checked only when the program runs:`);
    list(res.open, p => ` (${p.why})`);
  }
  return out.join('\n');
}
