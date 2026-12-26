// Which programs need the big stack? The CLI's worker thread has 512 MB of it, for recursion
// thousands of calls deep, but starting it takes longer than most programs run. A program whose
// fns can't call themselves, directly or through each other, never goes deeper than it has fns.
// Every doubt counts as yes: the only cost is the slower start.

const TAKES_FN = { map: 1, filter: 1, any: 1, all: 1, count: 1, fold: 2, sortWith: 1, sortBy: 1, serve: 1 };

function walk(node, visit) {
  if (node == null || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) walk(n, visit); return; }
  if (node.t) visit(node);
  for (const k of Object.keys(node)) if (k !== 'mod' && k !== 'pos') walk(node[k], visit);
}

// ast: a checked program (names already resolved). isBuiltin: name -> bool.
export function mayRecurse(ast, isBuiltin) {
  const fns = new Map(); // name -> the fn names its text mentions, called or passed on
  walk(ast.stmts, (n) => { if (n.t === 'Fn') fns.set(n.name, fns.get(n.name) ?? new Set()); });
  let doubt = false;
  walk(ast.stmts, (n) => {
    if (n.t === 'Fn') {
      const mentions = fns.get(n.name);
      walk([n.body, n.expects, n.ensures], (m) => {
        const name = m.t === 'Call' ? m.callee : m.t === 'Ident' ? m.name : null;
        if (name != null && fns.has(name)) mentions.add(name);
      });
    }
    if (n.t !== 'Call' || fns.has(n.callee)) return;
    // a fn held in a variable, parameter or field can be any fn, itself included
    if (!isBuiltin(n.callee)) doubt = true;
    const f = n.args[TAKES_FN[n.callee]];
    if (f && f.t !== 'Lambda' && !(f.t === 'Ident' && fns.has(f.name))) doubt = true;
  });
  if (doubt) return true;
  const state = new Map(); // 1 = on the path, 2 = done
  const cyclic = (name) => {
    if (state.get(name) === 1) return true;
    if (state.get(name) === 2) return false;
    state.set(name, 1);
    for (const m of fns.get(name)) if (cyclic(m)) return true;
    state.set(name, 2);
    return false;
  };
  return [...fns.keys()].some(cyclic);
}
