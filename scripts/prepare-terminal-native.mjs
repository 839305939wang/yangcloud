import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

/**
 * pnpm's strict dependency store may materialize node-pty's prebuilt helper without its execute
 * bits. The native pty module launches prebuilds/<platform>-<arch>/spawn-helper as an executable,
 * so restore the owner/group/other execute bits during installation (and again defensively before
 * the console terminal starts a PTY).
 */
function resolveHelper() {
  const require = createRequire(import.meta.url);
  const main = require.resolve('node-pty');
  return path.resolve(path.dirname(main), '..', 'prebuilds', process.platform + '-' + process.arch, 'spawn-helper');
}
const helper = resolveHelper();
if (process.platform === 'win32') {
  console.log('[terminal-native] Windows ConPTY needs no spawn-helper chmod');
} else if (!fs.existsSync(helper)) {
  console.log('[terminal-native] spawn-helper not found at ' + helper + ' (node-pty may have been built from source into build/Release)');
} else {
  const mode = fs.statSync(helper).mode & 0o777;
  if ((mode & 0o111) !== 0o111) {
    fs.chmodSync(helper, mode | 0o755);
    console.log('[terminal-native] restored execute bits on ' + helper + ' (' + mode.toString(8) + ' -> ' + ((mode | 0o755) & 0o777).toString(8) + ')');
  } else {
    console.log('[terminal-native] spawn-helper already executable (' + mode.toString(8) + ')');
  }
}
