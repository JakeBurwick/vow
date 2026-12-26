#!/usr/bin/env node
// Vow CLI — run .vow programs with real I/O.
//   node cli.js program.vow [args...]     run a program
//   node cli.js --check program.vow       type-check only, run nothing
//
// cli-main.js does the work. It runs right here, or, for a program that may recurse deeply,
// again on a worker thread with a 512 MB stack (see goDeep there).

// `vow prog.vow | head` closes the pipe early; exit quietly like other CLI tools
// instead of crashing with a Node stack trace.
for (const s of [process.stdout, process.stderr]) {
  s.on('error', (e) => { if (e.code === 'EPIPE') process.exit(process.exitCode ?? 0); throw e; });
}

try { await import('./cli-main.js'); }
catch (e) { console.error(e); process.exitCode = 2; }
