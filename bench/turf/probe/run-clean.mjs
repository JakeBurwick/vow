// Runs a change-request set in clean folders: each agent gets its own folder outside the repo, holding only the ticket's
// visible checks, the program to change and (for Vow) the language and its guide. Hidden checks, trap lists, references,
// other agents' programs and RESULTS.md are not in it. Every step is recorded (stream-json), so a run that looks outside
// its folder can be found afterwards: node bench/turf/probe/run-clean.mjs --audit --set bad12
//   vowshort  bench/VOW_GUIDE_SHORT.md, with the full guide there to search
//   vowfull   bench/VOW_GUIDE.md and bench/EXAMPLES.md, as in bad12's PROMPT.md
//   pyadv     Python with the advice paragraph in the prompt · pyplain  Python without it
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, cpSync, readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const SET = arg('--set', 'bad12'), conds = arg('--conds', 'vowshort').split(','), jobs = Number(arg('--jobs', '6')), model = arg('--model', 'haiku');
const [r0, r1] = arg('--runs', '1-8').split('-').map(Number);
const ROOT = arg('--root'); // where the folders go: outside this repo
const out = join(here, 'bench/scratch', `${SET}-clean`), logs = join(out, 'logs');

if (process.argv.includes('--audit')) {
  let bad = 0, n = 0;
  for (const f of readdirSync(logs).filter((f) => f.endsWith('.jsonl'))) {
    n++;
    const uses = readFileSync(join(logs, f), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { const j = JSON.parse(l); return j.type === 'assistant' ? j.message.content.filter((c) => c.type === 'tool_use') : []; } catch { return []; } });
    const hits = uses.map((u) => JSON.stringify(u.input)).filter((s) => /vow-lang|Desktop|\/Users\/|tasks\.js|score\.mjs|refs\/|RESULTS|\.\.\/|find \/|ls ~|cd ~/.test(s.replace(/\/Users\/[^"\s]*\/tool-results\/[^"\s]*/g, '')));
    if (hits.length) { bad++; console.log(f, hits.map((h) => h.slice(0, 200))); }
  }
  console.log(`${n} runs, ${bad} to look at`);
  process.exit(0);
}
if (!ROOT) { console.error('--root DIR is required'); process.exit(2); }

const md = readFileSync(join(here, `bench/turf/${SET}/PROMPT.md`), 'utf8');
const block = (h) => md.split(`\n## ${h}\n`)[1].match(/```text\n([\s\S]*?)\n```/)[1];
const TPL = { vow: block('Vow'), py: block('Python') };
const READ_FULL = 'Everything you know about it is in bench/VOW_GUIDE.md and bench/EXAMPLES.md (verified example programs). Read both before you start.';
const READ_SHORT = 'What you need is in bench/VOW_GUIDE_SHORT.md. Read it before you start; bench/VOW_GUIDE.md is the full reference, to search when something is missing.';
if (!TPL.vow.includes(READ_FULL)) throw new Error('the Vow prompt changed: update READ_FULL');
const advice = readFileSync(join(here, 'bench/turf/probe/run-agents.mjs'), 'utf8').match(/const PROBE_TEXT = [\s\S]*?(?=const \{ BAD_TASKS \})/)[0];
const EDIT_TEXT = new Function(advice + '; return EDIT_TEXT;')();
const { BAD_TASKS } = await import(join(here, `bench/turf/${SET}/tasks.js`));

const JUDGE = `// Runs the ticket's checks on a program: node ticket/run.mjs FILE
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const file = resolve(process.argv[2]), root = join(import.meta.dirname, '..');
const checks = JSON.parse(readFileSync(join(import.meta.dirname, 'checks.json'), 'utf8'));
let fails = 0;
for (const c of checks) {
  const cwd = mkdtempSync(join(tmpdir(), 'ticket-files-'));
  for (const [n, t] of Object.entries(c.files ?? {})) writeFileSync(join(cwd, n), t);
  const [bin, a] = file.endsWith('.py') ? ['python3', [file]] : ['node', [join(root, 'cli.js'), file]];
  const r = spawnSync(bin, [...a, ...(c.args ?? [])], { cwd, encoding: 'utf8', timeout: 20000, input: '', env: { PATH: process.env.PATH } });
  rmSync(cwd, { recursive: true, force: true });
  if (r.status === 0 && r.stdout.replace(/\\n+$/, '') === c.expect) continue;
  fails++;
  console.log('--- args: ' + JSON.stringify(c.args));
  for (const [n, t] of Object.entries(c.files ?? {})) console.log('file ' + n + ':\\n' + t);
  console.log('expected:\\n' + c.expect + '\\ngot (exit ' + r.status + '):\\n' + r.stdout + r.stderr);
}
console.log(fails ? 'FAIL: ' + fails + ' of ' + checks.length + ' checks' : 'PASS: all ' + checks.length + ' checks');
process.exit(fails ? 1 : 0);
`;

mkdirSync(logs, { recursive: true });
const work = [];
for (let r = r0; r <= (r1 ?? r0); r++) for (const c of conds) for (const t of BAD_TASKS) {
  const lang = c.startsWith('vow') ? 'vow' : 'py', id = `${c}-${t.id}-d${r}`, dir = join(ROOT, id), file = `work/program.${lang}`;
  const log = join(logs, `${id}.jsonl`), save = join(out, c, `${t.id}-d${r}${lang}.${lang}`);
  if (existsSync(log)) { console.log(`skip ${id}`); continue; }
  mkdirSync(join(dir, 'work'), { recursive: true }); mkdirSync(join(dir, 'ticket'), { recursive: true }); mkdirSync(dirname(save), { recursive: true });
  const from = join(here, 'bench/scratch', lang === 'vow' ? 'bad11-haiku-vowpmt' : 'bad11-haiku-pyrul', `${t.id.replace(/-2$/, '')}-d${r}${lang}.${lang}`);
  copyFileSync(from, join(dir, file));
  writeFileSync(join(dir, 'ticket/run.mjs'), JUDGE);
  writeFileSync(join(dir, 'ticket/checks.json'), JSON.stringify(t.checks.map(({ args, files, expect }) => ({ args, files, expect }))));
  if (lang === 'vow') {
    for (const f of ['cli.js', 'cli-main.js', 'package.json']) copyFileSync(join(here, f), join(dir, f));
    cpSync(join(here, 'lang'), join(dir, 'lang'), { recursive: true });
    mkdirSync(join(dir, 'bench'));
    for (const f of c === 'vowshort' ? ['VOW_GUIDE_SHORT.md', 'VOW_GUIDE.md'] : ['VOW_GUIDE.md', 'EXAMPLES.md']) copyFileSync(join(here, 'bench', f), join(dir, 'bench', f));
  }
  let p = TPL[lang].replaceAll(`node bench/turf/${SET}/run.mjs {{TASK}} `, 'node ticket/run.mjs ')
    .replaceAll(`bench/scratch/${SET}/{{TASK}}-{{RUN}}${lang}.${lang}`, file).replaceAll('{{SPEC}}', t.spec.trimEnd()).replaceAll('{{INPUT}}', t.input);
  if (c === 'vowshort') p = p.replace(READ_FULL, READ_SHORT);
  if (/\{\{|bench\/turf|bench\/scratch/.test(p.replace(t.spec.trimEnd(), ''))) throw new Error('a path or placeholder is left in the prompt: ' + p);
  work.push({ id, dir, file, log, save, prompt: `Work in the folder ${dir}: every path below is relative to it, so cd there first.\n\n` + p + (c === 'pyadv' ? '\n\n' + EDIT_TEXT : '') });
}
if (process.argv.includes('--dry')) { console.log(work[0].prompt); process.exit(0); }

const one = (w) => new Promise((resolve) => {
  const t0 = Date.now(), before = readFileSync(join(w.dir, w.file), 'utf8');
  const p = spawn('claude', ['-p', '--model', model, '--no-session-persistence', '--output-format', 'stream-json', '--verbose',
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--setting-sources', '',
    '--allowedTools', 'Bash Read Write Edit Glob Grep', '--disallowedTools', 'WebFetch WebSearch Task Agent',
  ], { cwd: w.dir, env: { ...process.env, CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1' }, stdio: ['pipe', 'pipe', 'pipe'] });
  let so = '', se = '';
  p.stdout.on('data', (d) => { so += d; }); p.stderr.on('data', (d) => { se += d; });
  const kill = setTimeout(() => p.kill('SIGKILL'), 12 * 60_000);
  p.on('close', (code) => {
    clearTimeout(kill);
    writeFileSync(w.log, so + (se ? JSON.stringify({ type: 'stderr', text: se }) + '\n' : ''));
    const now = readFileSync(join(w.dir, w.file), 'utf8');
    writeFileSync(w.save, now);
    console.log(`${new Date().toISOString().slice(11, 19)} ${w.id} exit=${code} ${Math.round((Date.now() - t0) / 1000)}s ${now === before ? 'UNCHANGED' : 'saved'}`);
    resolve();
  });
  p.stdin.end(w.prompt);
});
let next = 0;
await Promise.all(Array.from({ length: jobs }, async () => { while (next < work.length) await one(work[next++]); }));
console.log('done');
