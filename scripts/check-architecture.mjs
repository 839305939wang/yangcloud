import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoots = ['server/src', 'web/src'];
const sourceFiles = [];
for (const dir of sourceRoots) {
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) sourceFiles.push(full);
    }
  };
  walk(path.join(root, dir));
}
const rel = (file) => path.relative(root, file).split(path.sep).join('/');
const byFile = new Map();
for (const file of sourceFiles) {
  const text = fs.readFileSync(file, 'utf8');
  const deps = [];
  for (const match of text.matchAll(/(?:from\s+|import\s*)['"]([^'"]+)['"]/g)) {
    const specifier = match[1];
    if (!specifier.startsWith('.')) continue;
    const base = path.resolve(path.dirname(file), specifier);
    const candidates = [base, base + '.ts', base + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx')];
    const target = candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
    if (target) deps.push(target);
  }
  byFile.set(file, deps);
}
const errors = [];
const state = new Map();
const cycles = new Set();
function visit(file, trail) {
  if (state.get(file) === 1) {
    const cycle = trail.slice(trail.indexOf(file)).map(rel).concat(rel(file)).join(' -> ');
    cycles.add(cycle);
    return;
  }
  if (state.get(file) === 2) return;
  state.set(file, 1);
  for (const dep of byFile.get(file) || []) visit(dep, [...trail, file]);
  state.set(file, 2);
}
for (const file of sourceFiles) visit(file, []);
for (const cycle of cycles) errors.push('Local import cycle: ' + cycle);

// Rule 1: shared UI primitives never reach back into product features, state or networking.
for (const [file, deps] of byFile) {
  const name = rel(file);
  if (name.startsWith('web/src/ui/')) {
    for (const dep of deps) {
      const target = rel(dep);
      if (target.startsWith('web/src/') && !target.startsWith('web/src/ui/') && !target.startsWith('web/src/util.')) {
        errors.push('Shared UI primitive imports product layer: ' + name + ' -> ' + target);
      }
    }
  }
}
// Rule 2: shell modules stay generic; pages are wired only in the route registry and the two unauthenticated entry pages (account setup/login and invitation onboarding).
for (const [file, deps] of byFile) {
  const name = rel(file);
  if (name.startsWith('web/src/layout/')) {
    for (const dep of deps) if (/\/pages\//.test(rel(dep))) errors.push('Layout imports page: ' + name + ' -> ' + rel(dep));
  }
  if (name === 'web/src/App.tsx') {
    const authEntries = ['/pages/AuthPage.tsx', '/pages/InvitationPage.tsx'];
    for (const dep of deps) if (/\/pages\//.test(rel(dep)) && !authEntries.some(entry => rel(dep).endsWith(entry))) errors.push('App shell imports a page outside the route registry: ' + rel(dep));
  }
}
// Rule 3: SessionDetail is a composition layer. API and streaming concerns belong to its controller hook.
const detailPath = path.join(root, 'web/src/pages/SessionDetail.tsx');
if (!fs.existsSync(detailPath)) errors.push('Missing SessionDetail composition layer');
else {
  const detail = fs.readFileSync(detailPath, 'utf8');
  const lineCount = detail.split('\n').length;
  if (lineCount > 120) errors.push('SessionDetail composition layer is too large (' + lineCount + ' lines; limit 120)');
  if (/\b(cloudApi|EventSource|useState|useRef|useMemo)\b/.test(detail)) errors.push('SessionDetail contains transport or state logic instead of delegating to its controller hook');
  for (const part of ['useSessionController', 'SessionHeader', 'ChatTimeline', 'ChatComposer', 'SessionAside', 'SessionDialogs', 'SessionChatToolbar']) {
    if (!detail.includes(part)) errors.push('SessionDetail no longer composes expected module: ' + part);
  }
}
// Rule 4: the old server monolith and duplicate heaps must not come back.
for (const retired of ['server/src/api.ts']) if (fs.existsSync(path.join(root, retired))) errors.push('Retired monolith is back: ' + retired);
if (!fs.existsSync(path.join(root, 'server/src/app.ts'))) errors.push('Missing server application composition module');
if (!fs.existsSync(path.join(root, 'server/src/routes/cloud/index.ts')) || !fs.existsSync(path.join(root, 'server/src/routes/console/index.ts'))) errors.push('Missing route composition modules');
if (!fs.existsSync(path.join(root, 'web/src/routes.tsx'))) errors.push('Missing frontend route registry');
const uiIndex = fs.readFileSync(path.join(root, 'web/src/ui/index.ts'), 'utf8');
for (const primitive of ['Button', 'Card', 'StatusBadge', 'Modal', 'Field', 'Copy', 'Feedback', 'PageHeader', 'AgentGlyph']) if (!uiIndex.includes('./' + primitive)) errors.push('UI barrel lost primitive group: ' + primitive);

if (errors.length) {
  console.error('Architecture check failed:\n' + errors.map((error) => '  - ' + error).join('\n'));
  process.exit(1);
}
const featureFiles = [...byFile.keys()].filter((file) => rel(file).startsWith('web/src/features/session/')).map(rel);
console.log('Architecture check passed: ' + sourceFiles.length + ' TypeScript modules, ' + byFile.size + ' graph nodes, 0 local cycles, 0 layer violations.');
console.log('Session composition: ' + featureFiles.length + ' cohesive modules under web/src/features/session; pages/SessionDetail.tsx is a thin orchestrator.');
console.log('Server composition: server/src/app.ts -> routes/{cloud,console} + services; each domain route registers through its own router module.');
