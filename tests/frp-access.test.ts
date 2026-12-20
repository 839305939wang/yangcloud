import { spawnSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
let passed = 0;
function check(condition: unknown, message: string): void { if (!condition) throw new Error('FRP helper: ' + message); passed++; }
const cli = path.join(ROOT, 'scripts', 'frp-access.mjs');
const modulePath = '../scripts/frp-access.mjs';
const mod: any = await import(modulePath);

const fixture = [
  'serverAddr = "frp.example.test"',
  'serverPort = 443',
  'auth.method = "token"',
  'auth.token = "SENTINEL_DO_NOT_ECHO_7c31"',
  'transport.protocol = "wss"',
  'transport.tls.enable = true',
  'transport.tls.serverName = "frp.example.test"',
  'transport.tls.useSystemCa = true',
  'transport.tls.certFile = "/private/client.crt"',
  'transport.tls.keyFile = "/private/client.key"',
  '[[proxies]]',
  'name = "yangcloud-web"',
  'type = "tcp"',
  'localIP = "127.0.0.1"',
  'localPort = 4310',
  'remotePort = 4321'
].join('\n');

check(mod.normalizeOrigin('https://public.example.test/') === 'https://public.example.test', 'accepts a trailing slash on an HTTPS origin');
for (const bad of ['http://public.example.test', 'https://public.example.test/path', 'https://public.example.test/?q=1', 'https://user@public.example.test', 'not-a-url', '']) check(mod.normalizeOrigin(bad) === null, 'rejects non-origin/plain HTTP input: ' + bad);
const parsed = mod.parseFrpcConfig(fixture);
check(parsed.protocol === 'wss' && parsed.serverPort === 443 && parsed.localPort === 4310 && parsed.remotePort === 4321, 'parses public WSS fields and loopback proxy target');
check(parsed.tokenConfigured === true && parsed.hasClientCert && parsed.hasClientKey && parsed.useSystemCa, 'recognizes token, mTLS client cert and system CA configuration');
check(!JSON.stringify(parsed).includes('SENTINEL_DO_NOT_ECHO_7c31'), 'parsed report never carries the auth token value');
const valid = mod.assessFrpcConfig(fixture, { mode: 0o600, certMode: 0o600, keyMode: 0o600, port: 4310 });
check(valid.passed && Object.values(valid.checks).every(Boolean), 'valid private WSS config passes all checks');
check(!JSON.stringify(valid).includes('SENTINEL_DO_NOT_ECHO_7c31'), 'assessment output remains sanitized');
check(!mod.assessFrpcConfig(fixture, { mode: 0o644, certMode: 0o600, keyMode: 0o600, port: 4310 }).checks.private_config, 'world-readable config fails private_config');
check(!mod.assessFrpcConfig(fixture.replace('transport.protocol = "wss"', 'transport.protocol = "tcp"'), { mode: 0o600, certMode: 0o600, keyMode: 0o600 }).passed, 'plain TCP control is rejected');
check(!mod.assessFrpcConfig(fixture, { mode: 0o600, certMode: 0o644, keyMode: 0o600 }).passed, 'non-private client certificate is rejected');
check(!mod.assessFrpcConfig(fixture, { mode: 0o600, certMode: 0o600, keyMode: 0o600, port: 4311 }).passed, 'tunnel to another local port is rejected');
check(!mod.assessFrpcConfig(fixture.replace('remotePort = 4321', 'remotePort = 4322'), { mode: 0o600, certMode: 0o600, keyMode: 0o600 }).passed, 'unexpected remote port is rejected');

const policy = { registration: 'closed', registration_enabled: false, secure_cookies: true, hsts: true, valid: true };
const localGood = { status: 200, health: { ok: true, name: 'yangcloud', version: '4.6.0', remote_access: policy }, auth: { registrationEnabled: false, setupRequired: false } };
const local = mod.assessLocalEvidence(localGood);
check(local.hardened && local.initialized && local.version === '4.6.0' && Object.values(local.checks).every(Boolean), 'hardened initialized local server is accepted');
check(!mod.assessLocalEvidence({ ...localGood, auth: { registrationEnabled: true, setupRequired: false } }).hardened, 'open registration is not treated as hardened');
check(!mod.assessLocalEvidence({ ...localGood, health: { ...localGood.health, remote_access: { ...policy, secure_cookies: false } } }).hardened, 'insecure cookies are not treated as hardened');
check(!mod.assessLocalEvidence({ ...localGood, auth: { registrationEnabled: false, setupRequired: true } }).initialized, 'uninitialized first-run server is not treated as ready');

const remoteGood = { origin: 'https://public.example.test', status: 200, health: { ok: true, name: 'yangcloud', version: '4.6.0', remote_access: policy }, auth: { registrationEnabled: false, setupRequired: false }, headers: { hsts: 'max-age=15552000', frame: 'DENY', nosniff: 'nosniff', csp: "default-src 'self'; frame-ancestors 'none'" }, rootStatus: 200, authStatus: 200, writeStatus: 200, writeOk: true, writeCookieSecure: true };
const remote = mod.assessRemoteState(remoteGood, '4.6.0');
check(remote.passed && Object.keys(remote.checks).length === 14, 'complete HTTPS evidence passes all fourteen checks');
check(!mod.assessRemoteState(remoteGood, '4.5.0').passed, 'public version drift from local is rejected');
check(!mod.assessRemoteState({ ...remoteGood, headers: { ...remoteGood.headers, frame: 'SAMEORIGIN' } }, '4.6.0').passed, 'missing clickjacking header is rejected');
check(!mod.assessRemoteState({ ...remoteGood, writeCookieSecure: false }, '4.6.0').passed, 'non-Secure reverse-proxy session cookie is rejected');
check(!mod.assessRemoteState({ ...remoteGood, origin: 'http://public.example.test' }, '4.6.0').passed, 'plain HTTP public origin is rejected');
check(!mod.assessRemoteState({ ...remoteGood, auth: { registrationEnabled: true, setupRequired: false } }, '4.6.0').passed, 'open public registration is rejected');

check(mod.parseLaunchctlPrint('pid = 123\nstate = running\n', 0).running, 'running LaunchAgent output is parsed');
const spawning = mod.parseLaunchctlPrint('pid = 123\nstate = spawn scheduled\n', 0);
check(spawning.loaded && !spawning.running && spawning.state === 'spawn', 'non-running loaded state is not called healthy');
check(mod.parseLaunchctlPrint('', 113).loaded === false, 'missing LaunchAgent is reported unloaded');

const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
check(help.status === 0 && help.stdout.includes('status|doctor|enable|disable') && help.stdout.includes('不触碰数据'), 'CLI help documents safe reversible commands');
const invalid = spawnSync(process.execPath, [cli, 'unknown-command'], { encoding: 'utf8' });
check(invalid.status === 2 && invalid.stdout === '', 'unknown CLI command fails with exit code 2 and no side effects');
console.log('FRP local access helpers: ' + passed + ' checks passed.');
