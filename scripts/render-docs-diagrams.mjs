#!/usr/bin/env node
// Render docs/diagrams/manifest.json SVG sources to PNG previews with headless Chrome.
// Run: pnpm docs:diagrams   (optional: node scripts/render-docs-diagrams.mjs --only=13,01)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'docs', 'diagrams');
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',').filter(Boolean)) : null;
const selected = manifest.diagrams.filter((d) => !only || only.has(d.id) || only.has(String(d.order).padStart(2, '0')));

function findChrome() {
  const override = process.env.YANGCLOUD_CHROME;
  const candidates = [override, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error('找不到 Chrome / Chromium。请设置 YANGCLOUD_CHROME 为浏览器可执行文件路径。');
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Error('不是合法 PNG: ' + file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length };
}

function runChrome(chrome, args, timeoutMs = 60000) {
  return new Promise((resolve) => {
    let done = false; let stderr = '';
    const child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish(false, 'Chrome 超时 ' + timeoutMs + 'ms'); }, timeoutMs);
    function finish(ok, msg) { if (done) return; done = true; clearTimeout(timer); resolve({ ok, msg }); }
    child.stderr.on('data', (c) => { if (stderr.length < 8000) stderr += String(c); });
    child.on('error', (e) => finish(false, e.message));
    child.on('close', (code, signal) => finish(code === 0, code === 0 ? 'ok' : 'Chrome exit=' + code + ' signal=' + signal + ' ' + stderr.slice(-700)));
  });
}

const chrome = findChrome();
let failed = 0;
if (!selected.length) { console.error('没有匹配的图：' + (onlyArg || '')); process.exit(1); }
for (const d of selected) {
  const svg = path.join(DIR, d.svg); const png = path.join(DIR, d.png);
  if (!fs.existsSync(svg)) { console.error('[fail] missing ' + d.svg); failed++; continue; }
  const source = fs.readFileSync(svg, 'utf8');
  if (!source.includes('width="' + d.width + '" height="' + d.height + '"')) { console.error('[fail] manifest/SVG size mismatch ' + d.svg); failed++; continue; }
  fs.rmSync(png, { force: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-diagram-'));
  try {
    const args = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--force-device-scale-factor=1', '--allow-file-access-from-files', '--window-size=' + d.width + ',' + d.height, '--screenshot=' + png, '--user-data-dir=' + profile, pathToFileURL(svg).href];
    const r = await runChrome(chrome, args);
    if (!r.ok) throw new Error(r.msg);
    if (!fs.existsSync(png)) throw new Error('Chrome 未生成 PNG');
    const got = pngSize(png);
    if (got.width !== d.width || got.height !== d.height) throw new Error('PNG 尺寸 ' + got.width + '×' + got.height + '，manifest 要求 ' + d.width + '×' + d.height);
    console.log('[render] ' + d.id + '  ' + got.width + '×' + got.height + '  ' + (got.bytes / 1024).toFixed(1) + ' kB');
  } catch (e) {
    failed++; console.error('[fail] ' + d.id + ': ' + e.message);
  } finally { fs.rmSync(profile, { recursive: true, force: true }); }
}
if (failed) process.exit(1);
console.log('done: ' + selected.length + ' diagram(s) rendered with ' + chrome);
