import { createHash } from 'node:crypto';
import { AppError } from './util.ts';

/** Qoder-compatible Environment config. The host may only schedule environments it can prepare here. */
export const ENV_SCRIPT_MAX_BYTES = 64 * 1024;
export const ENV_PACKAGE_MAX_ITEMS = 128;
export const ENV_PACKAGE_MAX_LENGTH = 256;
export type EnvManager = 'apt' | 'npm' | 'pip';
export type EnvPackages = Record<EnvManager, string[]>;
export type EnvironmentRuntimeConfig = { type: 'cloud'; packages: EnvPackages; setup_script: string; startup_script: string };
const MANAGERS: EnvManager[] = ['apt', 'npm', 'pip'];
const EMPTY_PACKAGES = (): EnvPackages => ({ apt: [], npm: [], pip: [] });
function bad(message: string): never { throw new AppError(400, message, { code: 'invalid_environment_config' }); }

function packageList(manager: EnvManager, value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) bad('config.packages.' + manager + ' 必须是字符串数组。');
  if (value.length > ENV_PACKAGE_MAX_ITEMS) bad('config.packages.' + manager + ' 最多 ' + ENV_PACKAGE_MAX_ITEMS + ' 项。');
  return value.map((item) => {
    if (typeof item !== 'string') bad('config.packages.' + manager + ' 的每项必须是字符串。');
    if (!item || item.length > ENV_PACKAGE_MAX_LENGTH) bad('config.packages.' + manager + ' 的包规格长度必须在 1–' + ENV_PACKAGE_MAX_LENGTH + ' 字符之间。');
    // Package specs are passed as argv (never a shell). Reject option-looking or control-bearing values.
    if (item.startsWith('-') || !/^[A-Za-z0-9@][A-Za-z0-9@._+=<>~^:/\[\]-]*$/.test(item)) bad('config.packages.' + manager + ' 包含无效的包规格：' + item);
    return item;
  });
}

export function emptyPackages(): EnvPackages { return EMPTY_PACKAGES(); }
export function parseStoredPackages(raw: unknown): EnvPackages {
  let value: any = raw; if (typeof raw === 'string') { try { value = JSON.parse(raw); } catch { value = {}; } }
  if (!value || typeof value !== 'object') return EMPTY_PACKAGES();
  return { apt: Array.isArray(value.apt) ? value.apt.map(String) : [], npm: Array.isArray(value.npm) ? value.npm.map(String) : [], pip: Array.isArray(value.pip) ? value.pip.map(String) : [] };
}
export function environmentConfigFromRow(row: any): EnvironmentRuntimeConfig {
  return { type: 'cloud', packages: parseStoredPackages(row?.packages), setup_script: typeof row?.setup_script === 'string' ? row.setup_script : '', startup_script: typeof row?.startup_script === 'string' ? row.startup_script : '' };
}
export function publicEnvironmentConfig(cfg: EnvironmentRuntimeConfig): any {
  return { type: 'cloud', packages: { type: 'packages', apt: [...cfg.packages.apt], npm: [...cfg.packages.npm], pip: [...cfg.packages.pip], cargo: [], gem: [], go: [] }, setup_script: cfg.setup_script, startup_script: cfg.startup_script };
}
function scriptField(input: any, key: 'setup_script' | 'startup_script', current?: string): string {
  if (input[key] === undefined) return current ?? '';
  if (typeof input[key] !== 'string') bad('config.' + key + ' 必须是字符串。');
  if (Buffer.byteLength(input[key], 'utf8') > ENV_SCRIPT_MAX_BYTES) bad('config.' + key + ' 最大为 64 KB。');
  return input[key];
}
/** Validate a full or partial config, merging omitted fields from the current row on update. */
export function normalizeEnvironmentConfig(input: unknown, current?: EnvironmentRuntimeConfig): EnvironmentRuntimeConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad('config 必须是对象。');
  const src = input as any; const base = current || { type: 'cloud' as const, packages: EMPTY_PACKAGES(), setup_script: '', startup_script: '' };
  if (src.type !== undefined && src.type !== 'cloud') bad(src.type === 'self_hosted' ? '当前单机版只支持 cloud Environment；self_hosted 执行器尚未实现。' : 'config.type 只支持 cloud。');
  let packages = base.packages;
  if (src.packages !== undefined) {
    if (!src.packages || typeof src.packages !== 'object' || Array.isArray(src.packages)) bad('config.packages 必须是对象。');
    if (src.packages.type !== undefined && src.packages.type !== 'packages') bad('config.packages.type 必须是 packages。');
    for (const reserved of ['cargo', 'gem', 'go']) { if (src.packages[reserved] !== undefined && (!Array.isArray(src.packages[reserved]) || src.packages[reserved].length)) bad('config.packages.' + reserved + ' 是保留字段，当前不支持安装。'); }
    packages = { apt: src.packages.apt === undefined ? [...base.packages.apt] : packageList('apt', src.packages.apt), npm: src.packages.npm === undefined ? [...base.packages.npm] : packageList('npm', src.packages.npm), pip: src.packages.pip === undefined ? [...base.packages.pip] : packageList('pip', src.packages.pip) };
  }
  return { type: 'cloud', packages, setup_script: scriptField(src, 'setup_script', base.setup_script), startup_script: scriptField(src, 'startup_script', base.startup_script) };
}
export function environmentConfigDigest(cfg: EnvironmentRuntimeConfig, purpose: 'setup' | 'startup' | 'packages'): string {
  return requireDigest(purpose === 'setup' ? { packages: cfg.packages, setup_script: cfg.setup_script } : purpose === 'startup' ? { startup_script: cfg.startup_script } : { packages: cfg.packages });
}
function requireDigest(value: unknown): string { return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16); }
