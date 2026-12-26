// Runner for held-out set 11: like ../bad/lib.mjs (same LOUD and happy rules, imported from it; same timeouts,
// same PATH-only environment), but every check carries files. Each run gets a fresh temp directory that
// holds the check's files and is the program's working directory; it is removed afterwards.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { langOf } from '../bad/lib.mjs';

export { happyOk, isLoud, langOf, LOUD_WORDS } from '../bad/lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const vowCli = join(here, '..', '..', '..', 'cli.js');
const MAX_OUT = 1024 * 1024; // spawnSync's default maxBuffer, which the shared lib uses

const CMD = {
  py: (f, a) => ['python3', [f, ...a], 15000],
  ts: (f, a) => ['deno', ['run', '--no-prompt', '-q', '--allow-read', f, ...a], 15000],
  vow: (f, a) => ['node', [vowCli, f, ...a], 20000],
};

// -> Promise<{ stdout, stderr, code, timedOut }>
export function runOne(file, chk) {
  const [bin, argv, timeout] = CMD[langOf(file)](resolve(file), chk.args ?? []);
  const cwd = mkdtempSync(join(tmpdir(), 'ticket-files-'));
  for (const [name, text] of Object.entries(chk.files ?? {})) {
    mkdirSync(dirname(join(cwd, name)), { recursive: true });
    writeFileSync(join(cwd, name), text);
  }
  return new Promise((done) => {
    const out = [], errs = [];
    let size = 0, timedOut = false, failure = '', settled = false;
    const p = spawn(bin, argv, { cwd, env: { PATH: process.env.PATH }, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { timedOut = true; p.kill('SIGKILL'); }, timeout);
    const take = (list) => (d) => {
      size += d.length;
      if (size > MAX_OUT) { failure = 'Error: too much output'; p.kill('SIGKILL'); } else list.push(d);
    };
    p.stdout.on('data', take(out));
    p.stderr.on('data', take(errs));
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      rmSync(cwd, { recursive: true, force: true });
      done({ stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(errs).toString('utf8') + failure, code: timedOut || failure ? null : code, timedOut });
    };
    p.on('error', (e) => { failure = String(e); finish(null); });
    p.on('close', finish);
  });
}

// Runs fn over items, at most `jobs` at a time; results keep the order of items.
export async function pool(items, fn, jobs = 6) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, async () => {
    while (next < items.length) { const i = next++; results[i] = await fn(items[i], i); }
  }));
  return results;
}
