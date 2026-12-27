// Runs a bad-data set's agent rounds (--set bad4|bad5) headless: one fresh `claude -p` (Haiku) per task, language and run,
// with the exact prompts in bench/turf/<set>/PROMPT.md. Conditions:
//   vow    this repo (probe on)          -> bench/scratch/<set>/
//   vowctl the control worktree (probe off, guide without it) -> its bench/scratch/<set>/
//   vowv1  a worktree at the first probe (format corruptions only) -> its bench/scratch/<set>/
//   vowtxt a worktree with the probe text in the guide but the probe itself off -> its bench/scratch/<set>/
//   vownd  a worktree at c226470: probe v2 before the date swap (97923fc)
//   vowlit a worktree at 9eae227: the probe only saw inputs written literally inside run(...)
//   vowrep a worktree at b1ca24c: same probe, report ending on the --no-probe tip instead of the FAILED verdict
//   vownop a worktree at d7f4747 with the probe off and removed from the guide (current language otherwise)
//   vowfil a worktree on branch probe-files: run(args, stdin, files), and the probe corrupts files too
//   vowtop a worktree on branch guide-top: vowfil, with the probe paragraph at the top of the guide and a firmer 'No tests yet' line
//   vowrul a worktree on branch probe-rules: vowtop, and the probe also breaks rules the test data follows
//   vowpmt vowrul (b319d52), with pyrul's paragraph at the end of the Vow prompt too
//   pyrul  Python with that version of the probe paragraph in its prompt -> vow-lang-nofiles
//   vownof a worktree at the commit before that: the probe skips programs that read files
//   pytxt  Python with the Vow guide's probe paragraph added to its prompt (no such tool exists for it) -> vow-lang-nofiles
//   vowed, pyed  change requests (bad12): a fresh agent edits a finished bad11 program (rows vowpmt, pyrul), with no
//          paragraph about the probe in either prompt; Vow's guide still has it
//   pyeda  pyed with the paragraph in the prompt, in the wording Vow's guide had for vowed
//   ts, py this repo                     -> bench/scratch/<set>/
//   node bench/turf/probe/run-agents.mjs --set bad5 --conds vow,vowctl,ts,py --runs 1-4 [--jobs 5]
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const REPO = { vowctl: join(here, '..', 'vow-lang-control'), vowv1: join(here, '..', 'vow-lang-v1'), vowtxt: join(here, '..', 'vow-lang-textonly'), vownd: join(here, '..', 'vow-lang-nodates'), vowlit: join(here, '..', 'vow-lang-litprobe'), vowrep: join(here, '..', 'vow-lang-oldreport'), vownop: join(here, '..', 'vow-lang-noprobe'), vowfil: join(here, '..', 'vow-lang-files'), vowtop: join(here, '..', 'vow-lang-top'), vownof: join(here, '..', 'vow-lang-nofiles'), pytxt: join(here, '..', 'vow-lang-nofiles'), vowed: join(here, '..', 'vow-lang-edit'), pyed: join(here, '..', 'vow-lang-editpy'), pyeda: join(here, '..', 'vow-lang-editpy2'), vowpmt: join(here, '..', 'vow-lang-prompt'), vowrul: join(here, '..', 'vow-lang-rules'), pyrul: join(here, '..', 'vow-lang-nofiles') }; // other worktrees
const START = { vowed: 'bad11-haiku-vowpmt', pyed: 'bad11-haiku-pyrul', pyeda: 'bad11-haiku-pyrul' }; // the finished programs an agent is asked to change
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const conds = arg('--conds', 'vow,vowctl,ts,py').split(',');
const [r0, r1] = arg('--runs', '1-4').split('-').map(Number);
const jobs = Number(arg('--jobs', '5'));
const model = arg('--model', 'haiku');
const SET = arg('--set', 'bad4');

const md = readFileSync(join(here, `bench/turf/${SET}/PROMPT.md`), 'utf8');
const block = (heading) => md.split(`\n## ${heading}\n`)[1].match(/```text\n([\s\S]*?)\n```/)[1];
const TPL = { vow: block('Vow'), ts: block('TypeScript'), py: block('Python') };
// the guide's paragraph, with the Vow-only parts (vow test, run(...), effects, the off switch) reworded for Python
const PROBE_TEXT = `**The bad-input probe.** A finished program is also run by a probe. It takes the inputs from the ticket's examples (arguments, stdin and files), corrupts one thing at a time (an empty input, a header with no rows, a number field that reads \`12a\`, \`NaN\` or empty, a missing or null JSON field, a list where an object was, an impossible date, a row with a field too few, two lines, two numbers or two dates in a line trading places, two dates in a JSON record trading places, an event in a log happening twice, a log cut to its first line when that leaves a result line with no answer) and reruns the program on each copy. It also reruns the input with its last line break removed (or added) and reports a different answer, since both are the same data. A copy that exits 0 with no error line, and prints something different from the uncorrupted run, is listed with what it printed, and the probe fails.`;
const RULES_TEXT = PROBE_TEXT.replace('It also reruns the input with', 'It also learns the rules the example data follows and breaks them one at a time: a name that no other file or table has, one id on two rows that disagree, a negative number in a column with none, a total that no longer adds up, two files that give one thing different values, a date outside the period it belongs to, a log step that is missing or comes twice. It also reruns the input with') +
  " It cannot know the rules of the ticket's subject, so a pass is not proof: go through each file and each pair of files for values that are well written and still impossible (two entries that cannot both be true, more used than there is, a step out of order, a limit passed), and stop with an error for each one.";
const EDIT_TEXT = RULES_TEXT.replace('more used than there is', 'more items taken than were in stock') +
  ' Stop only for what cannot be true: an overdrawn account, a loss, a refund, a tie or an unusually large value can be real, so print it.';
const { BAD_TASKS } = await import(join(here, `bench/turf/${SET}/tasks.js`));

const work = [];
for (let r = r0; r <= (r1 ?? r0); r++) for (const c of conds) for (const t of BAD_TASKS) {
  const lang = c.startsWith('vow') ? 'vow' : c.slice(0, 2);
  const repo = REPO[c] ?? here;
  const run = `d${r}`;
  const spec = execFileSync(process.execPath, [`bench/turf/${SET}/run.mjs`, t.id, '--spec'], { cwd: repo, encoding: 'utf8' }).trimEnd();
  const prompt = `Work in the repository at ${repo}: every path below is relative to it, so cd there first.\n\n` +
    TPL[lang].replaceAll('{{TASK}}', t.id).replaceAll('{{SPEC}}', spec).replaceAll('{{INPUT}}', t.input)
      .replaceAll('{{RUN}}', run).replaceAll('{{EXT}}', lang) + (c === 'pytxt' ? '\n\n' + PROBE_TEXT : c === 'pyrul' ? '\n\n' + RULES_TEXT : c === 'pyeda' ? '\n\n' + EDIT_TEXT : c === 'vowpmt' ? '\n\n' + RULES_TEXT + ' In Vow this probe is part of `node cli.js test FILE`.' : '');
  const out = join(repo, `bench/scratch/${SET}/${t.id}-${run}${lang}.${lang}`);
  const from = START[c] && join(here, 'bench/scratch', START[c], `${t.id.replace(/-2$/, '')}-${run}${lang}.${lang}`);
  work.push({ from, c, lang, repo, run, task: t.id, prompt, out, tag: `${SET}-${run}${lang}${c === lang ? '' : '-' + c.slice(3)}` });
}

const logDir = join(here, `bench/scratch/${SET}/logs`);
mkdirSync(logDir, { recursive: true });
const one = (w) => new Promise((resolve) => {
  const log = join(logDir, `${w.c}-${w.task}-${w.run}.json`);
  if (w.from ? existsSync(log) : existsSync(w.out)) { console.log(`skip ${w.c} ${w.task} ${w.run} (exists)`); return resolve(); }
  if (w.from) { mkdirSync(dirname(w.out), { recursive: true }); copyFileSync(w.from, w.out); }
  const t0 = Date.now();
  const p = spawn('claude', ['-p', '--model', model, '--no-session-persistence', '--output-format', 'json',
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--setting-sources', '',
    '--allowedTools', 'Bash Read Write Edit Glob Grep', '--disallowedTools', 'WebFetch WebSearch Task Agent',
  ], { cwd: w.repo, env: { ...process.env, CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', VOW_BENCH_TAG: w.tag }, stdio: ['pipe', 'pipe', 'pipe'] });
  let so = '', se = '';
  p.stdout.on('data', d => { so += d; }); p.stderr.on('data', d => { se += d; });
  const kill = setTimeout(() => p.kill('SIGKILL'), 20 * 60_000);
  p.on('close', (code) => {
    clearTimeout(kill);
    writeFileSync(log, so + (se ? '\n--stderr--\n' + se : ''));
    console.log(`${new Date().toISOString().slice(11, 19)} ${w.c.padEnd(6)} ${w.task.padEnd(15)} ${w.run} exit=${code} ${Math.round((Date.now() - t0) / 1000)}s ${!existsSync(w.out) ? 'NO FILE' : w.from && readFileSync(w.from, 'utf8') === readFileSync(w.out, 'utf8') ? 'UNCHANGED' : 'saved'}`);
    resolve();
  });
  p.stdin.end(w.prompt);
});

let next = 0;
await Promise.all(Array.from({ length: jobs }, async () => { while (next < work.length) await one(work[next++]); }));
console.log('done');
