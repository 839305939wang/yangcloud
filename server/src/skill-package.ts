import crypto from 'node:crypto';
import path from 'node:path';
import YAML from 'yaml';
import yauzl from 'yauzl';

/** Qoder-compatible Skill package limits (bytes, before compression and after extraction). */
export const SKILL_ARCHIVE_MAX = 50 * 1024 * 1024;
export const SKILL_UNCOMPRESSED_MAX = 50 * 1024 * 1024;
export const SKILL_MANIFEST_MAX = 512 * 1024;
export const SKILL_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;

export class SkillPackageError extends Error { constructor(message: string) { super(message); this.name = 'SkillPackageError'; } }

export type SkillFile = { path: string; data: Buffer };
export type SkillPackage = {
  name: string; description: string; directory: string; manifest: string; files: SkillFile[];
  archive: Buffer; contentSize: number; contentSha256: string; displayTitle?: string; metadata?: Record<string, any>;
};

type CrcTable = Uint32Array;
let crcTable: CrcTable | null = null;
function makeCrcTable(): CrcTable {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); table[n] = c >>> 0; }
  return table;
}
export function crc32(buf: Buffer): number {
  if (!crcTable) crcTable = makeCrcTable();
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Validate an archive-relative POSIX path; reject traversal, absolute/drive paths, backslashes and NUL. */
export function safeSkillPath(raw: string, allowDirectory = false): string {
  if (typeof raw !== 'string' || !raw.length || raw.length > 512) throw new SkillPackageError('技能包内路径为空或过长。');
  if (raw.includes('\\') || raw.includes('\0') || raw.includes(':')) throw new SkillPackageError('技能包路径含有不支持的字符：' + raw);
  let p = raw;
  if (allowDirectory && p.endsWith('/')) p = p.slice(0, -1);
  if (!p || p.startsWith('/') || p.endsWith('/')) throw new SkillPackageError('技能包路径必须是相对文件路径：' + raw);
  for (const seg of p.split('/')) if (!seg || seg === '.' || seg === '..') throw new SkillPackageError('技能包路径不得包含空段、. 或 ..：' + raw);
  return p;
}

type Header = { name: string; description: string };
export function parseSkillManifest(manifest: string): Header {
  if (typeof manifest !== 'string' || !manifest.trim()) throw new SkillPackageError('SKILL.md 不能为空。');
  if (Buffer.byteLength(manifest, 'utf8') > SKILL_MANIFEST_MAX) throw new SkillPackageError('SKILL.md 超过 512KB 上限。');
  const m = manifest.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) throw new SkillPackageError('SKILL.md 必须以 YAML frontmatter（---）开头，并声明 name 与 description。');
  let data: any;
  try { data = YAML.parse(m[1], { uniqueKeys: true, maxAliasCount: 20 }); } catch (e: any) { throw new SkillPackageError('SKILL.md 的 YAML frontmatter 无效：' + String(e?.message || e).split('\n')[0]); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new SkillPackageError('SKILL.md frontmatter 必须是 YAML 对象。');
  const name = data.name; const description = data.description;
  if (typeof name !== 'string' || !name.length || name.length > 64 || !SKILL_NAME_RE.test(name)) throw new SkillPackageError('frontmatter.name 必填：1–64 位小写字母、数字、连字符或下划线，且以字母或数字开头。');
  if (typeof description !== 'string' || !description.trim().length || description.length > 5120) throw new SkillPackageError('frontmatter.description 必填：1–5120 字符的字符串。');
  return { name, description };
}

export function buildSkillManifest(name: string, description: string, body: string): string {
  const header = YAML.stringify({ name, description }).trimEnd();
  return '---\n' + header + '\n---\n\n' + String(body || '').trim() + '\n';
}

export function skillBody(manifest: string): string {
  const m = String(manifest || '').replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
  return m ? m[2].trim() : String(manifest || '');
}

// Minimal deterministic ZIP STORE writer. STORE avoids per-version compression variance and
// keeps migrations synchronous; inputs are capped at 50MB. UTF-8 names, fixed DOS timestamp.
function dosDateTime(d: Date): { time: number; date: number } {
  return { time: ((d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1)) & 0xffff, date: (((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate()) & 0xffff };
}
export function createSkillArchive(files: SkillFile[]): Buffer {
  if (!files.length) throw new SkillPackageError('技能包至少需要包含 SKILL.md。');
  const seen = new Set<string>(); const locals: Buffer[] = []; const centrals: Buffer[] = []; let offset = 0; const dt = dosDateTime(new Date('2020-01-01T00:00:00Z'));
  for (const f of files) {
    const p = safeSkillPath(f.path); if (seen.has(p)) throw new SkillPackageError('技能包包含重复路径：' + p); seen.add(p);
    const name = Buffer.from(p, 'utf8'); const data = f.data; const crc = crc32(data);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dt.time, 10); local.writeUInt16LE(dt.date, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    locals.push(local, name, data);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dt.time, 12); central.writeUInt16LE(dt.date, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30); central.writeUInt16LE(0, 32); central.writeUInt16LE(0, 34); central.writeUInt16LE(0, 36); central.writeUInt32LE(0o100644 << 16 >>> 0, 38); central.writeUInt32LE(offset, 42);
    centrals.push(central, name); offset += local.length + name.length + data.length; if (offset > 0xffffffff - 1048576) throw new SkillPackageError('技能包超过 ZIP 大小上限。');
  }
  const cdSize = centrals.reduce((n, b) => n + b.length, 0);
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10); eocd.writeUInt32LE(cdSize, 12); eocd.writeUInt32LE(offset, 16); eocd.writeUInt16LE(0, 20);
  const out = Buffer.concat([...locals, ...centrals, eocd]); if (out.length > SKILL_ARCHIVE_MAX) throw new SkillPackageError('技能压缩包超过 50MB 上限。'); return out;
}

function decodeUtf8(buf: Buffer, label: string): string { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { throw new SkillPackageError(label + ' 不是合法 UTF-8 文本。'); } }

async function extractZip(archive: Buffer): Promise<SkillFile[]> {
  if (!archive.length) throw new SkillPackageError('上传的 ZIP 为空。'); if (archive.length > SKILL_ARCHIVE_MAX) throw new SkillPackageError('技能压缩包超过 50MB 上限。');
  return await new Promise<SkillFile[]>((resolve, reject) => {
    let failed = false; let entries = 0; let total = 0; const files: SkillFile[] = []; const seen = new Set<string>();
    const fail = (e: any) => { if (!failed) { failed = true; reject(e instanceof SkillPackageError ? e : new SkillPackageError('技能 ZIP 无法解析：' + String(e?.message || e))); } };
    yauzl.fromBuffer(archive, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true, strictFileNames: true }, (err, zip) => {
      if (err || !zip) return fail(err || new Error('not a zip file'));
      zip.on('error', fail);
      zip.on('end', () => { if (!failed) resolve(files); });
      zip.on('entry', (entry: yauzl.Entry) => {
        if (failed) return;
        try {
          entries++; if (entries > 1000) throw new SkillPackageError('技能包文件数量超过 1000 个上限。');
          if ((entry.generalPurposeBitFlag & 1) !== 0) throw new SkillPackageError('不支持加密的 ZIP 条目。');
          const mode = (entry.externalFileAttributes >>> 16) & 0o170000; if (mode === 0o120000) throw new SkillPackageError('技能包不得包含符号链接。');
          const isDir = entry.fileName.endsWith('/');
          const p = safeSkillPath(entry.fileName, isDir);
          if (isDir) { zip.readEntry(); return; }
          if ((entry.externalFileAttributes >>> 16 & 0o170000) === 0o040000) throw new SkillPackageError('ZIP 目录条目格式异常：' + entry.fileName);
          if (seen.has(p)) throw new SkillPackageError('技能包包含重复路径：' + p); seen.add(p);
          if (entry.uncompressedSize > SKILL_UNCOMPRESSED_MAX || total + entry.uncompressedSize > SKILL_UNCOMPRESSED_MAX) throw new SkillPackageError('技能包解压后超过 50MB 上限。');
          zip.openReadStream(entry, (streamErr, stream) => {
            if (streamErr || !stream) return fail(streamErr || new Error('cannot read entry'));
            const chunks: Buffer[] = []; let got = 0;
            stream.on('data', (c: Buffer) => { got += c.length; total += c.length; if (got > entry.uncompressedSize || total > SKILL_UNCOMPRESSED_MAX) { stream.destroy(new Error('解压大小超出声明或 50MB 限制')); return; } chunks.push(c); });
            stream.on('error', fail);
            stream.on('end', () => {
              if (failed) return;
              const data = Buffer.concat(chunks);
              if (data.length !== entry.uncompressedSize) return fail(new Error('条目大小与声明不符：' + p));
              if (crc32(data) !== entry.crc32 >>> 0) return fail(new Error('CRC 校验失败：' + p));
              files.push({ path: p, data }); zip.readEntry();
            });
          });
        } catch (e) { try { zip.close(); } catch {} fail(e); }
      });
      zip.readEntry();
    });
  });
}

/** Extract a previously validated immutable version archive for sandbox installation (CRC, sizes and safe paths enforced). */
export async function extractSkillArchive(archive: Buffer): Promise<SkillFile[]> { return extractZip(archive); }

function shapePackage(files: SkillFile[], archive: Buffer, displayTitle?: string): SkillPackage {
  const seen = new Set<string>(); let total = 0;
  for (const f of files) { f.path = safeSkillPath(f.path); if (seen.has(f.path)) throw new SkillPackageError('技能包包含重复路径：' + f.path); seen.add(f.path); total += f.data.length; if (total > SKILL_UNCOMPRESSED_MAX) throw new SkillPackageError('技能包解压后超过 50MB 上限。'); }
  if (!files.length) throw new SkillPackageError('技能包不能为空，至少包含 <name>/SKILL.md。');
  const tops = new Set(files.map(f => f.path.split('/')[0])); if (tops.size !== 1) throw new SkillPackageError('技能包必须有且只有一个顶级目录，目录名必须等于 SKILL.md 的 name。');
  const top = [...tops][0]; for (const f of files) if (!f.path.startsWith(top + '/')) throw new SkillPackageError('技能包文件必须全部位于顶级目录 ' + top + '/ 内。');
  const manifestFile = files.find(f => f.path === top + '/SKILL.md'); if (!manifestFile) throw new SkillPackageError('技能包缺少 ' + top + '/SKILL.md。');
  const manifest = decodeUtf8(manifestFile.data, 'SKILL.md'); const header = parseSkillManifest(manifest);
  if (header.name !== top) throw new SkillPackageError('技能包顶级目录名（' + top + '）必须等于 SKILL.md frontmatter.name（' + header.name + '）。');
  if (displayTitle !== undefined && (displayTitle.length < 1 || displayTitle.length > 255 || !displayTitle.trim())) throw new SkillPackageError('display_title 必须是 1–255 字符的非空字符串。');
  return { name: header.name, description: header.description, directory: top, manifest, files: files.slice().sort((a, b) => a.path.localeCompare(b.path)), archive, contentSize: archive.length, contentSha256: crypto.createHash('sha256').update(archive).digest('hex'), ...(displayTitle !== undefined ? { displayTitle: displayTitle.trim() } : {}) };
}

/** Accept either one .zip under the files field, or one/more bare file parts with relative filenames. */
export async function readSkillUpload(parts: { originalname: string; buffer: Buffer }[], uploadedFields: { display_title?: string; metadata?: string } = {}): Promise<SkillPackage> {
  if (!parts.length) throw new SkillPackageError('缺少 files 字段：请上传 .zip 或 <name>/SKILL.md 文件树。');
  let zipPart: { originalname: string; buffer: Buffer } | null = null;
  if (parts.length === 1 && /\.zip$/i.test(parts[0].originalname)) zipPart = parts[0];
  let files: SkillFile[]; let archive: Buffer;
  if (zipPart) {
    if (zipPart.buffer.length > SKILL_ARCHIVE_MAX) throw new SkillPackageError('技能压缩包超过 50MB 上限。');
    files = await extractZip(zipPart.buffer); archive = zipPart.buffer;
    const basename = path.posix.basename(zipPart.originalname.replace(/\\/g, '/'));
    var defaultTitle = basename.replace(/\.zip$/i, '');
  } else {
    let raw = 0; files = [];
    for (const p of parts) { raw += p.buffer.length; if (raw > SKILL_UNCOMPRESSED_MAX) throw new SkillPackageError('裸文件总大小超过 50MB 上限。'); const clean = safeSkillPath(p.originalname); files.push({ path: clean, data: p.buffer }); }
    archive = createSkillArchive(files);
    var defaultTitle = '';
  }
  const pkg = shapePackage(files, archive, uploadedFields.display_title);
  let metadata: Record<string, any> = {};
  if (uploadedFields.metadata !== undefined && uploadedFields.metadata !== '') {
    let m: any; try { m = JSON.parse(uploadedFields.metadata); } catch { throw new SkillPackageError('metadata 必须是合法的 JSON 对象字符串。'); }
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new SkillPackageError('metadata 必须是 JSON 对象。'); metadata = m;
  }
  pkg.metadata = metadata;
  if (pkg.displayTitle === undefined) pkg.displayTitle = (zipPart ? defaultTitle : pkg.name) || pkg.name;
  return pkg;
}

/** Build the first immutable snapshot for a legacy flat Skill row. Names are legacy-safe identifiers. */
export function legacySkillPackage(row: { id: string; name: string; description: string; content: string }): SkillPackage {
  const base = String(row.name || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z0-9]+/, '').replace(/-+$/g, '').slice(0, 48);
  const name = SKILL_NAME_RE.test(base) ? base : 'legacy-' + row.id.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(-24);
  const manifest = buildSkillManifest(name, String(row.description || '').trim() || String(row.name || name), row.content || '');
  const files = [{ path: name + '/SKILL.md', data: Buffer.from(manifest, 'utf8') }]; const archive = createSkillArchive(files);
  return shapePackage(files, archive, String(row.name || '').trim().slice(0, 255) || name);
}
