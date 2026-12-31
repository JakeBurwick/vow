// Vow CLI body, imported by cli.js. A program that may recurse deeply is handed to a worker
// thread with a bigger stack, which runs this same file from the top (goDeep).
// Vow CLI — run .vow programs with real I/O.
//   node cli.js program.vow [args...]     run a program
//   node cli.js --check program.vow       type-check only, run nothing
//   node cli.js --interp program.vow      run on the tree-walking interpreter instead of
//                                         the compiled JS backend (lang/compile.js)
//   node cli.js --seed 42 program.vow     reproducible random() / randomInt() (also VOW_SEED=42)
//   node cli.js --max-steps N program.vow stop after N statements (default 50,000,000; 0 = no limit)
//   node cli.js test program.vow [--filter word]   run the program's test blocks (exit 1 if any fails),
//                                                  then the bad-input probe (--no-probe skips it)

import { readFile as fsRead, writeFile as fsWrite, appendFile as fsAppend } from 'node:fs/promises';
import { readSync, writeSync, readFileSync, realpathSync, readlinkSync } from 'node:fs';
import process from 'node:process';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { check, BUILTIN_NAMES, TEST_BUILTINS } from './lang/checker.js';
import { createRun, runRecorder, memoryFiles } from './lang/interp.js';
import { createCompiledRun } from './lang/runtime.js';
import { VowError, formatDiag, nodeLoc } from './lang/diagnostics.js';
import { loadProgram, nodeHost } from './lang/modules.js';
import { mayRecurse } from './lang/stack.js';
// the parts only some commands need (testing, probe, promises, node:http) are imported where they
// are used: every one of them would add to the start of every program

const argv = process.argv.slice(2);
let acted = false; // has anything been written, read from stdin or sent? (see goDeep)
// From a worker thread console.log is asynchronous, and process.exit can come before it lands.
const say = (text) => writeOut(1, text + '\n'), complain = (text) => writeOut(2, text + '\n');
const USAGE = [
  'usage: vow <file.vow> [args...]            run a program',
  '       vow --check <file.vow>              type-check only, run nothing',
  '       vow test <file.vow> [--filter word] run the file\'s test blocks, then the bad-input probe',
  '       vow test --no-probe <file.vow>      tests only, no probe',
  '       vow --interp <file.vow> [args...]   interpreter instead of the compiler',
  '       vow --max-steps N <file.vow>        stop after N statements (0 = no limit)',
  '       vow --seed N <file.vow>             reproducible random() / randomInt()',
  '       vow --sandbox <file.vow>            pure computation only: no net, fs or env',
  '       vow --allow net[=host],fs[=dir],env[=NAME] <file.vow>   sandbox with these grants',
  '                                           (a bare net, fs or env grants all hosts, paths or variables)',
  '       vow --allow fs-read[=dir] <file.vow>  files may be read, never written',
  '       vow --help | --version',
].join('\n');
if (argv[0] === '--help' || argv[0] === '-h') { say(USAGE); process.exit(0); }
if (argv[0] === '--version' || argv[0] === '-v') {
  const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  say(`vow ${version}`);
  process.exit(0);
}
// `vow test file.vow`: run the file's test blocks instead of the program (flags may come first)
let testMode = false;
if (argv[0] === 'test') { testMode = true; argv.shift(); }
// vow test runs the bad-input probe after the tests pass (lang/probe.js); --no-probe skips it
let noProbe = false;
// Sandbox policy. Any --allow (or --sandbox) turns it on; then the program may only reach
// what is listed. `--allow net` = any host, `--allow net=host:port`, `--allow fs=./dir`,
// `--allow env=NAME`. Repeat the flag for more. `--sandbox` alone = pure computation only.
// `--allow fs-read[=dir]` is the read-only file grant: readFile works there, and a program
// that can write any file is refused before it runs unless a full `fs` grant is also given.
const policy = { on: false, caps: new Map(), read: undefined }; // cap -> null (any) | string[] (scoped); read: same shape, fs-read grants
let checkOnly = false;
let forceInterp = false;
// --memory-files (the probe's own flag, not in the usage text): the files come as one JSON object on
// fd 3, writes are reported on fd 4 as JSON lines, and the disk is never touched
let memFiles = false;
// --seed N (or VOW_SEED=N) makes random() / randomInt() reproducible
let seed = process.env.VOW_SEED;
// --max-steps N: statements executed before the run is stopped (0 = unlimited)
let maxSteps = 50_000_000;
while (argv[0]?.startsWith('--')) {
  const flag = argv.shift();
  if (flag === '--check') checkOnly = true;
  else if (flag === '--interp') forceInterp = true;
  else if (flag === '--no-probe') noProbe = true;
  else if (flag === '--seed') seed = argv.shift();
  else if (flag === '--max-steps') {
    const n = argv.shift();
    if (!/^\d+$/.test(String(n ?? '').trim())) { complain(`✗ --max-steps takes a whole number of steps (0 = no limit), got "${n}"`); process.exit(2); }
    maxSteps = Number(n) === 0 ? Infinity : Number(n);
  }
  else if (flag === '--sandbox') policy.on = true;
  else if (flag === '--memory-files') { memFiles = true; policy.on = true; policy.caps.set('fs', null); }
  else if (flag === '--allow') {
    policy.on = true;
    for (const part of (argv.shift() ?? '').split(',').filter(Boolean)) {
      const [cap, scope] = part.split('=');
      if (cap === 'fs-read') {
        if (scope == null) policy.read = null;
        else if (policy.read !== null) policy.read = [...(policy.read ?? []), scope];
        continue;
      }
      if (!['net', 'fs', 'env'].includes(cap)) { complain(`✗ --allow: unknown capability '${cap}' (net, fs, fs-read, env)`); process.exit(2); }
      if (scope == null) policy.caps.set(cap, null);
      else if (policy.caps.get(cap) !== null) policy.caps.set(cap, [...(policy.caps.get(cap) ?? []), scope]);
    }
  } else { complain(`✗ unknown flag ${flag}\n${USAGE}`); process.exit(2); }
}
if (argv[0] === 'test' && !testMode) { testMode = true; argv.shift(); }
const file = argv[0];
// vow test file.vow --filter word: only the tests whose name contains the word
let testFilter = null;
if (testMode) {
  const rest = argv.slice(1);
  while (rest.length) {
    const a = rest.shift();
    if (a === '--filter') {
      testFilter = rest.shift();
      if (testFilter == null || testFilter === '') { complain('✗ --filter takes a word: vow test file.vow --filter word'); process.exit(2); }
    } else if (a === '--no-probe') noProbe = true;
    else { complain(`✗ vow test takes a file, an optional --filter word and --no-probe, got "${a}"`); process.exit(2); }
  }
}
if (seed != null && seed !== '') {
  if (!/^-?\d+$/.test(String(seed).trim())) { complain(`✗ --seed / VOW_SEED must be a whole number, got "${seed}"`); process.exit(2); }
  seed = Number(seed);
} else seed = undefined;

if (!file) {
  complain(USAGE);
  process.exit(2);
}

let src;
try {
  src = await fsRead(file, 'utf8');
} catch (e) {
  complain(`✗ could not read ${file}: ${e.code ?? e.message}`);
  process.exit(2);
}

const ok = (v) => ({ tag: 'ok', val: v });
const err = (v) => ({ tag: 'err', val: v });
const programArgs = argv.slice(1);

// Output goes straight to the file descriptors, synchronously: everything a program printed
// is on the terminal (or in the pipe) before the next statement runs, so a prompt shows up
// before readLine() blocks and output never lands after the error text that followed it.
// (console.log from a worker thread is asynchronous and can reorder against stderr.)
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function writeOut(fd, text) {
  acted = true;
  const buf = Buffer.from(text, 'utf8');
  let off = 0;
  while (off < buf.length) {
    try { off += writeSync(fd, buf, off, buf.length - off); }
    catch (e) {
      if (e.code === 'EAGAIN') { sleep(5); continue; } // a non-blocking pipe is full: wait for the reader
      if (e.code === 'EPIPE') process.exit(process.exitCode ?? 0); // `vow prog.vow | head` closed early
      throw e;
    }
  }
}
const printLine = (line) => writeOut(1, line + '\n');
const errLine = (text) => writeOut(2, text + '\n');

// Standard input, read synchronously on fd 0 (a terminal or a pipe) and split into lines.
// A partial final line (no trailing newline) is still a line; \r\n counts as one newline.
// The decoder keeps a character that two reads cut in half, and drops a leading byte order mark.
const stdin = { buf: '', eof: false, chunk: Buffer.alloc(65536), text: new TextDecoder() };
function fillStdin() { // one read; false at end of input
  if (stdin.eof) return false;
  acted = true;
  for (;;) {
    let n;
    try { n = readSync(0, stdin.chunk, 0, stdin.chunk.length, null); }
    catch (e) {
      if (e.code === 'EAGAIN') { sleep(5); continue; } // non-blocking stdin with nothing to read yet
      if (e.code === 'EOF' || e.code === 'EBADF') { stdin.eof = true; return false; } // Windows console at Ctrl+Z; stdin closed
      throw e;
    }
    if (n === 0) { stdin.eof = true; stdin.buf += stdin.text.decode(); return false; }
    stdin.buf += stdin.text.decode(stdin.chunk.subarray(0, n), { stream: true });
    return true;
  }
}
function readLine() {
  for (;;) {
    const nl = stdin.buf.indexOf('\n');
    if (nl >= 0) {
      let line = stdin.buf.slice(0, nl);
      stdin.buf = stdin.buf.slice(nl + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      return ok(line);
    }
    if (!fillStdin()) {
      if (stdin.buf === '') return err('end of input');
      const line = stdin.buf; stdin.buf = '';
      return ok(line.endsWith('\r') ? line.slice(0, -1) : line);
    }
  }
}
function readAll() {
  while (fillStdin()) { /* until end of input */ }
  const text = stdin.buf; stdin.buf = '';
  return ok(text);
}

// the ok value of httpRequest: HttpResponse { status, headers (lower-case names), body }
const httpResponse = (res, body) => ({
  __struct: 'HttpResponse',
  fields: new Map([['status', res.status], ['headers', new Map([...res.headers.entries()])], ['body', body]]),
});
// the start of a failed response's body, so a 404 / 403 says what the server said
const bodyHint = (text) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t ? ` ${JSON.stringify(t.length > 200 ? t.slice(0, 197) + '...' : t)}` : '';
};

// fetch that holds every redirect to the net grant. With a host list, each hop is checked before the
// request to it goes out; a grant checked only on the first URL let that host send the program anywhere.
async function fetchGranted(url, init) {
  if (!policy.on || policy.caps.get('net') === null) return fetch(url, { ...init, redirect: 'follow' });
  let at = new URL(url), { method = 'GET', headers = {}, body } = init;
  for (let hops = 0; ; hops++) {
    if (!permits('net', h => h === at.host)) throw new Error(`redirected; ${denied('net', at.host).val}`);
    const res = await fetch(at, { ...init, method, headers, body, redirect: 'manual' });
    const to = res.headers.get('location');
    if (![301, 302, 303, 307, 308].includes(res.status) || to == null) return res;
    await res.body?.cancel();
    if (hops === 20) throw new Error('too many redirects');
    const next = new URL(to, at);
    // the same rules fetch follows: these redirects turn into a GET without the body
    if ((res.status === 303 && method !== 'HEAD') || (res.status < 303 && method === 'POST')) {
      if (method !== 'GET') headers = without(headers, /^content-/i);
      method = 'GET'; body = undefined;
    }
    if (next.origin !== at.origin) headers = without(headers, /^(authorization|proxy-authorization|cookie|host)$/i);
    at = next;
  }
}
const without = (headers, drop) => Object.fromEntries(Object.entries(headers).filter(([k]) => !drop.test(k)));

const ioBuiltins = {
  readFile: async ([p]) => {
    // Excel starts its "CSV UTF-8" files with a byte order mark: not part of the text, and
    // invisible in the first column's name
    try { return ok((await fsRead(p, 'utf8')).replace(/^\uFEFF/, '')); }
    catch (e) { return err(`could not read "${p}": ${e.code ?? e.message}`); }
  },
  writeFile: async ([p, text]) => {
    acted = true;
    try { await fsWrite(p, text); return ok(true); }
    catch (e) { return err(`could not write "${p}": ${e.code ?? e.message}`); }
  },
  // creates the file when it doesn't exist
  appendFile: async ([p, text]) => {
    acted = true;
    try { await fsAppend(p, text); return ok(true); }
    catch (e) { return err(`could not append to "${p}": ${e.code ?? e.message}`); }
  },
  httpGet: async ([url]) => {
    acted = true;
    try {
      const res = await fetchGranted(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) return err(`GET ${url} failed: HTTP ${res.status}${bodyHint(await res.text().catch(() => ''))}`);
      return ok(await res.text());
    } catch (e) {
      return err(`GET ${url} failed: ${e.cause?.code ?? e.message}`);
    }
  },
  // any status is an ok (the caller reads .status); only a failure to get a response is an err
  httpRequest: async ([method, url, headers, body]) => {
    acted = true;
    const m = method.toUpperCase();
    try {
      const res = await fetchGranted(url, {
        method: m, headers: Object.fromEntries(headers), signal: AbortSignal.timeout(15000),
        body: body === '' || m === 'GET' || m === 'HEAD' ? undefined : body,
      });
      return ok(httpResponse(res, await res.text()));
    } catch (e) {
      return err(`${m} ${url} failed: ${e.cause?.code ?? e.message}`);
    }
  },
  readLine: () => readLine(),
  readAll: () => readAll(),
  env: ([name]) => process.env[name] != null ? ok(process.env[name]) : err(`environment variable "${name}" is not set`),
  args: () => [...programArgs],
  // serve(port, handler): never returns while the server is up. Requests are handled one at a
  // time (the interpreter is single-threaded), each with a fresh step budget. A handler that
  // traps gets a 500 and the server keeps going. Binds 127.0.0.1 unless VOW_HOST is set
  // (set VOW_HOST=0.0.0.0 on a hosting platform).
  serve: async ([port, handler], node, ctx) => {
   acted = true;
   const { createServer } = await import('node:http');
   return new Promise((resolve) => {
    const host = process.env.VOW_HOST || '127.0.0.1';
    let chain = Promise.resolve();
    const server = createServer((req, res) => {
      const chunks = [];
      let size = 0, tooBig = false;
      req.on('data', (c) => { size += c.length; if (size > 1_000_000) { tooBig = true; req.destroy(); } else chunks.push(c); });
      req.on('end', () => {
        if (tooBig) return;
        const url = new URL(req.url, 'http://x');
        const vreq = new Map([
          ['method', req.method], ['path', url.pathname],
          ['query', url.search.slice(1)], ['body', Buffer.concat(chunks).toString('utf8')],
          ['authorization', req.headers.authorization ?? ''],
        ]);
        chain = chain.then(async () => {
          const started = Date.now();
          let r;
          try {
            r = await ctx.invoke(handler, [vreq]);
          } catch (e) {
            const msg = e instanceof VowError ? formatDiag(src, e.diag) : `internal error: ${e.message}`;
            errLine(`${req.method} ${url.pathname} -> 500\n${msg}`);
            r = { status: 500, type: 'text/plain; charset=utf-8', body: 'internal server error' };
          }
          res.writeHead(r.status, {
            'Content-Type': r.type,
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            // Vow pages can't run scripts or be framed: there is no way to add JS from Vow,
            // so a strict policy costs nothing and turns any missed escape() into a non-event
            ...(r.type.startsWith('text/html') ? {
              'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
            } : {}),
            ...(r.location ? { Location: r.location } : {}),
            ...(r.authenticate ? { 'WWW-Authenticate': `Basic realm="${String(r.authenticate).replace(/["\\]/g, '')}", charset="UTF-8"` } : {}),
            'Cache-Control': 'no-store',
          });
          res.end(r.body);
          errLine(`${req.method} ${url.pathname} -> ${r.status} (${Date.now() - started} ms)`);
        });
      });
    });
    server.requestTimeout = 15_000;
    server.on('error', (e) => resolve(err(`could not serve on port ${port}: ${e.code ?? e.message}`)));
    server.listen(port, host, () => errLine(`serving on http://${host === '0.0.0.0' ? 'localhost' : host}:${port}  (Ctrl+C to stop)`));
   });
  },
};

// Runtime backstop for scoped grants (hosts, dirs, names can be computed at runtime,
// so only the capability itself is provable before the run).
import { resolve as resolvePath, dirname, basename, join as joinPath, sep } from 'node:path';
const denied = (cap, what) => err(`sandbox: ${cap} access to ${what} is not allowed (--allow ${cap}=...)`);
const permits = (cap, test) => !policy.on || policy.caps.get(cap) === null || (policy.caps.get(cap) ?? []).some(test);
let memText = workerData?.memText ?? null; // already read by the main thread
if (memFiles) {
  const chunk = Buffer.alloc(65536), parts = [];
  while (memText == null) {
    let n;
    try { n = readSync(3, chunk, 0, chunk.length, null); }
    catch (e) {
      if (e.code === 'EAGAIN') { sleep(2); continue; }
      if (e.code === 'EOF') break;
      complain('✗ --memory-files is for the bad-input probe: it needs the files on fd 3'); process.exit(2);
    }
    if (n === 0) break;
    parts.push(Buffer.from(chunk.subarray(0, n)));
  }
  memText ??= Buffer.concat(parts).toString('utf8');
  Object.assign(ioBuiltins, memoryFiles(Object.entries(JSON.parse(memText)), (p, text) => writeOut(4, JSON.stringify([p, text]) + '\n')));
}
const raw = { ...ioBuiltins };
// Where a path really lands: every symlink on the way followed, also for a file that does not exist
// yet and for a link that points at nothing (writing through one creates its target).
function landing(p, links = 0) {
  const abs = resolvePath(p);
  try { return realpathSync(abs); } catch { /* some part of it does not exist */ }
  const up = dirname(abs);
  if (up === abs) return abs;
  const here = joinPath(landing(up, links), basename(abs));
  let to;
  try { to = readlinkSync(here); } catch { return here; } // not a link
  if (links >= 40) return null; // a loop of links lands nowhere
  return landing(resolvePath(dirname(here), to), links + 1);
}
const inside = (path, dir) => path != null && dir != null && (path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep));
const under = (p) => (d) => inside(landing(p), landing(d));
const mayRead = (p) => permits('fs', under(p)) || policy.read === null || (policy.read ?? []).some(under(p));
// The path that was checked is the path that is opened: the system reads "link/../x" from where the link
// points, the check reads it as "x". Messages keep the path the program wrote.
const opened = async (name, p, rest, anywhere) => {
  if (anywhere) return raw[name]([p, ...rest]);
  const abs = resolvePath(p), r = await raw[name]([abs, ...rest]);
  return r.tag === 'err' ? err(r.val.replace(`"${abs}"`, () => `"${p}"`)) : r;
};
const anyFs = !policy.on || policy.caps.get('fs') === null;
const guarded = {
  readFile: ([p]) => mayRead(p) ? opened('readFile', p, [], anyFs || policy.read === null) : denied('fs', `"${p}"`),
  writeFile: ([p, text]) => permits('fs', under(p)) ? opened('writeFile', p, [text], anyFs) : denied('fs', `"${p}"`),
  appendFile: ([p, text]) => permits('fs', under(p)) ? opened('appendFile', p, [text], anyFs) : denied('fs', `"${p}"`),
  httpGet: ([url]) => {
    let host; try { host = new URL(url).host; } catch { return err(`GET ${url} failed: invalid URL`); }
    return permits('net', h => h === host) ? raw.httpGet([url]) : denied('net', host);
  },
  httpRequest: (args) => {
    const [method, url] = args;
    let host; try { host = new URL(url).host; } catch { return err(`${method.toUpperCase()} ${url} failed: invalid URL`); }
    return permits('net', h => h === host) ? raw.httpRequest(args) : denied('net', host);
  },
  env: ([name]) => permits('env', n => n === name) ? raw.env([name]) : denied('env', `"${name}"`),
};
Object.assign(ioBuiltins, guarded);

// Starts this file again on a worker thread with a 512 MB stack and ends with its exit code.
// Every Vow call costs several JS frames on the interpreter, and real recursive programs go
// thousands of calls deep.
function goDeep() {
  const w = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2), workerData: { memText }, resourceLimits: { stackSizeMb: 512 } });
  return new Promise(() => {
    w.on('error', (e) => { console.error(e); process.exit(2); });
    w.on('exit', (code) => process.exit(code));
  });
}
const isStackError = (e) => e instanceof RangeError && /call stack/i.test(e.message);

try {
  // the main file plus every module it imports (relative to it), as one program
  const loaded = loadProgram(src, resolvePath(file), await nodeHost());
  src = loaded.src;
  const ast = loaded.ast;
  const { proved, effects, promises, shapes } = check(src, ast);
  if (isMainThread && !checkOnly && (testMode || mayRecurse(ast, (n) => BUILTIN_NAMES.includes(n) || TEST_BUILTINS.includes(n)))) await goDeep();
  // --check and test: try inputs against every promise the prover could not settle
  const promiseLines = async () => {
    if (!promises.length) return '';
    const { tryPromises, formatPromises } = await import('./lang/promises.js');
    const r = await tryPromises(src, ast, { promises, shapes });
    if (r.broken) throw r.broken;
    return formatPromises(src, r);
  };
  if (policy.on) {
    // Refuse before running a single statement if the program can reach anything not granted.
    const readOnly = policy.read !== undefined && !policy.caps.has('fs');
    const over = [...effects].filter(([cap]) => !policy.caps.has(cap) && !(cap === 'fs' && readOnly));
    if (!over.length && readOnly && effects.fsWrite) {
      const info = effects.fsWrite;
      const loc = info.node?.start != null ? nodeLoc(src, info.node) : null;
      const at = loc ? ` (${loc.file ? loc.file + ', ' : ''}line ${loc.line})` : '';
      complain(`✗ SandboxError: this program can write files, and the sandbox only grants reading them\n  fs: ${info.why}${at}\n  Nothing was run.\n  Likely fix: remove the write, or run with --allow fs=<dir> to let it write there`);
      process.exit(3);
    }
    if (over.length) {
      const lines = over.map(([cap, info]) => {
        const loc = info.node?.start != null ? nodeLoc(src, info.node) : null;
        const at = loc ? ` (${loc.file ? loc.file + ', ' : ''}line ${loc.line})` : '';
        return `  ${cap}: ${info.why}${at}`;
      });
      complain(`✗ SandboxError: this program needs capabilities the sandbox does not grant\n${lines.join('\n')}\n  Nothing was run.\n  Likely fix: remove that access, or run with --allow ${over.map(([c]) => c).join(',')}`);
      process.exit(3);
    }
  }
  if (checkOnly) {
    const promiseText = await promiseLines();
    const nmod = ast.modules ? ast.modules.length - 1 : 0;
    say(`✓ ${file}${nmod ? ` and ${nmod} imported module${nmod === 1 ? '' : 's'}` : ''} type-check${nmod ? '' : 's'}${proved > 0 ? ` (${proved} contract obligation${proved === 1 ? '' : 's'} proven safe statically)` : ''}`);
    if (promiseText) say(promiseText);
    // Nudge toward tests: agents read tool output far more reliably than the guide.
    if (!ast.stmts.some(st => st.t === 'Test')) {
      say(`  No tests yet, so this program is not finished: a spec's own checker rarely includes bad input, and nothing has tried any here. Add a \`test "name" { expectEq(run(${effects.has('fs') ? '["data.csv"], "", {"data.csv": "file text\\n"}' : '["arg"], ""'}), "expected output\\n") }\` block for each example and each error line in your spec, then run: vow test ${file} (it also reruns the program on corrupted copies of that input)`);
    }
    process.exit(0);
  }
  const runOpts = {
    out: printLine,
    err: errLine,
    maxSteps,
    maxDepth: 50000,
    stepYields: false,
    builtins: ioBuiltins,
    seed,
  };
  // Compiled by default; anything the compiler can't handle runs on the interpreter instead
  // (decided before a single statement runs, so output never changes).
  let compiled = null;
  if (!forceInterp) {
    try { compiled = createCompiledRun(src, ast, runOpts); }
    catch (e) { if (isMainThread && isStackError(e)) await goDeep(); if (process.env.VOW_DEBUG) errLine(`(compiler fallback: ${e.message})`); }
  }
  if (testMode) {
    const { runTests, formatResult, summary } = await import('./lang/testing.js');
    // every test block, one line each as it finishes, then a summary; exit 1 unless all passed
    const tests = compiled ? compiled.tests : createRun(src, ast, runOpts).tests;
    runRecorder.inputs = [];
    const results = await runTests(tests, { src, filter: testFilter, onResult: (r) => printLine(formatResult(r)) });
    const s = summary(results, { total: tests.length, filter: testFilter, file });
    printLine(s.line);
    if (testFilter == null) {
      const promiseText = await promiseLines(); // a broken promise ends here with exit 1
      if (promiseText) printLine(promiseText);
    }
    // the probe only means something once every test passes, and only on the whole suite
    if (s.code === 0 && !noProbe && testFilter == null) {
      const { probe, formatProbe } = await import('./lang/probe.js');
      const p = formatProbe(await probe(file, runRecorder.inputs, effects));
      if (p.text) printLine(p.text);
      process.exit(p.code);
    }
    process.exit(s.code);
  }
  if (compiled) await compiled.run();
  else {
    const { gen } = createRun(src, ast, runOpts);
    let r = gen.next();
    while (!r.done) {
      r = (r.value && r.value.await) ? gen.next(await r.value.await) : gen.next();
    }
  }
} catch (e) {
  if (e?.vowExit) { if (e.exitMessage) errLine(e.exitMessage); process.exit(e.exitCode); }
  if (e instanceof VowError) {
    errLine(formatDiag(src, e.diag));
    process.exit(1);
  }
  if (isStackError(e)) {
    // deep data rather than deep calls (JSON nested thousands of levels, a very long expression):
    // start over with the big stack, unless the program has already done something
    if (isMainThread && !acted) await goDeep();
    errLine('✗ RuntimeError: ran out of stack space\n  The program recursed deeper than the machine allows.\n  Likely fix: turn the deepest recursion into a loop.');
    process.exit(1);
  }
  throw e;
}
