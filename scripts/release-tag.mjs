#!/usr/bin/env node
// Tag the verified release commit and publish main + tag atomically.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dryRun = process.argv.includes('--dry-run');
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: node scripts/release-tag.mjs [--dry-run]');
  console.log('Validates the clean main checkout, tags HEAD v<package version>, then atomically pushes main and the tag to origin.');
  process.exit(0);
}

function fail(message) { console.error('release:tag: ' + message); process.exit(1); }
function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (result.error) fail(result.error.message);
  return { ok: result.status === 0, status: result.status, out: (result.stdout || '').trim(), err: (result.stderr || '').trim() };
}
function mustGit(args) { const r = git(args); if (!r.ok) fail('git ' + args[0] + ' failed: ' + (r.err || r.out)); return r.out; }

const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = String(packageJson.version || '');
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) fail('package.json version must be a plain X.Y.Z release version');
const versionSource = fs.readFileSync(path.join(root, 'server/src/version.ts'), 'utf8');
const runtimeVersion = versionSource.match(/export const APP_VERSION = '([^']+)';/)?.[1];
if (runtimeVersion !== version) fail('server/src/version.ts (' + String(runtimeVersion) + ') differs from package.json (' + version + ')');
if (mustGit(['symbolic-ref', '--short', 'HEAD']) !== 'main') fail('switch to main before releasing');
const dirty = mustGit(['status', '--porcelain']);
if (dirty) fail('working tree is not clean; commit the verified release first:\n' + dirty);
const remote = git(['remote', 'get-url', 'origin']);
if (!remote.ok) fail('origin remote is not configured');
const head = mustGit(['rev-parse', 'HEAD']);
const tag = 'v' + version;
const tagRef = 'refs/tags/' + tag;
const existing = git(['rev-parse', '--verify', '--quiet', tagRef + '^{commit}']);
if (existing.ok && existing.out !== head) fail(tag + ' already points to ' + existing.out.slice(0, 12) + ', not HEAD ' + head.slice(0, 12) + '; bump the version for a new release (never move a published tag)');
if (!existing.ok && existing.status !== 1) fail('could not inspect ' + tagRef + ': ' + existing.err);

if (dryRun) {
  console.log('release:tag dry-run OK: ' + tag + ' at ' + head.slice(0, 12) + '; would ' + (existing.ok ? 'reuse the existing local tag and ' : 'create a lightweight tag and ') + 'push main + ' + tag + ' to origin');
  process.exit(0);
}
if (!existing.ok) {
  mustGit(['tag', tag, head]);
  console.log('Created lightweight tag ' + tag + ' at ' + head.slice(0, 12));
} else {
  console.log('Local tag ' + tag + ' already points at HEAD; retrying publication');
}
const push = spawnSync('git', ['push', '--atomic', '-u', 'origin', 'HEAD:refs/heads/main', 'refs/tags/' + tag], { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
if (push.stdout) process.stdout.write(push.stdout);
if (push.stderr) process.stderr.write(push.stderr);
if (push.error || push.status !== 0) fail('push failed; local tag remains and can be retried only after checking remote state: ' + (push.error?.message || 'exit ' + push.status));
console.log('Published main + ' + tag + ' to origin');
