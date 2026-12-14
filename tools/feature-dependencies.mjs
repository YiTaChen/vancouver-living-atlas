// Static source graph, not a bundle analyzer. Never infer runtime readiness
// solely from an import. See docs/performance/feature-dependencies.md.
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2] || '.cache/feature-dependencies.json';
const root = process.cwd(),
  nodes = new Map(),
  pending = ['app/page.tsx', 'app/layout.tsx'];
const relative = (p) => path.relative(root, p).replaceAll(path.sep, '/');
function resolve(owner, ref) {
  if (!ref.startsWith('.') && !ref.startsWith('@/')) return;
  const file = ref.startsWith('@/')
    ? path.resolve(ref.slice(2))
    : path.resolve(path.dirname(owner), ref);
  for (const suffix of [
    '',
    '.ts',
    '.tsx',
    '.js',
    '.mjs',
    '.json',
    '/index.ts',
    '/index.tsx',
  ]) {
    if (fs.statSync(file + suffix, { throwIfNoEntry: false })?.isFile())
      return relative(file + suffix);
  }
}
while (pending.length) {
  const file = pending.pop();
  if (nodes.has(file)) continue;
  const node = {
    file,
    bytes: fs.statSync(file).size,
    edges: [],
    requests: [],
    consumers: [],
  };
  nodes.set(file, node);
  if (!/\.[mt]?[jt]sx?$/.test(file)) continue;
  const src = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  function add(n, ref, kind) {
    const line = src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1;
    const target = resolve(file, ref);
    if (target) {
      node.edges.push({ kind, target, line });
      pending.push(target);
    } else if (ref.startsWith('.') || ref.startsWith('@/'))
      throw Error('Missing ' + file + ' -> ' + ref);
  }
  function walk(n) {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) {
      const clause = n.importClause ?? n.exportClause;
      const named = clause?.namedBindings ?? clause;
      const erased =
        n.isTypeOnly ||
        clause?.isTypeOnly ||
        (!clause?.name &&
          named?.elements?.length &&
          named.elements.every((e) => e.isTypeOnly));
      if (n.moduleSpecifier)
        add(n, n.moduleSpecifier.text, erased ? 'type' : 'static');
    } else if (ts.isCallExpression(n)) {
      const first = n.arguments[0];
      if (
        n.expression.kind === ts.SyntaxKind.ImportKeyword &&
        first &&
        ts.isStringLiteralLike(first)
      )
        add(n, first.text, 'dynamic');
      else if (
        ts.isIdentifier(n.expression) &&
        n.expression.text === 'fetch' &&
        first
      )
        node.requests.push({
          line: src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1,
          expression: first.getText(src).slice(0, 160),
        });
    } else if (
      ts.isNewExpression(n) &&
      ts.isIdentifier(n.expression) &&
      n.expression.text === 'Worker'
    ) {
      const first = n.arguments?.[0]?.arguments?.[0];
      if (first && ts.isStringLiteralLike(first)) add(n, first.text, 'worker');
    }
    ts.forEachChild(n, walk);
  }
  walk(src);
}
for (const { file, edges } of nodes.values())
  for (const { kind, line, target } of edges)
    nodes.get(target).consumers.push({ file, kind, line });
function closure(file, seen = new Set()) {
  if (!seen.has(file)) {
    seen.add(file);
    for (const edge of nodes.get(file).edges)
      if (edge.kind === 'static') closure(edge.target, seen);
  }
  return seen;
}
const engine = 'lib/city/engine.ts',
  initial = closure('app/page.tsx', closure('app/layout.tsx'));
const city = closure(engine, new Set(initial));
const children = [];
for (const n of nodes.values())
  for (const e of n.edges)
    if (e.kind === 'dynamic' || e.kind === 'worker') {
      const privateFiles = [...closure(e.target)].filter((v) => !city.has(v));
      children.push({
        parent: n.file,
        ...e,
        privateFiles,
        sourceBytesOutsideCity: privateFiles.reduce(
          (sum, f) => sum + nodes.get(f).bytes,
          0,
        ),
      });
    }
for (const file of [
  'rocket-controller',
  'rocket-effects',
  'rocket-space',
  'tesla-controller',
  'assets/library-interior',
]) {
  if (city.has('lib/city/' + file + '.ts'))
    throw Error(file + ' unexpectedly enters the static city graph');
}
const data = {
  schema: 1,
  entry: ['app/layout.tsx', 'app/page.tsx'],
  engine,
  notes:
    'Source references. Static reachability includes guarded branches, before minification and tree shaking. Excludes packages. Fetch expressions are not a complete list of HTTP requests. A private set can overlap another private set.',
  initial: [...initial].sort((a, b) => a.localeCompare(b)),
  city: [...city].sort((a, b) => a.localeCompare(b)),
  children,
  modules: [...nodes.values()].sort((a, b) => a.file.localeCompare(b.file)),
};
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(data, null, 2) + '\n');
console.log({
  modules: nodes.size,
  initial: initial.size,
  city: city.size,
  edges: data.modules.flatMap((m) => m.edges).length,
  requests: data.modules.flatMap((m) => m.requests).length,
});
for (const c of children.filter((c) => !c.target.includes('qa')))
  console.log(
    c.kind,
    c.target,
    c.privateFiles.length,
    c.sourceBytesOutsideCity,
  );
