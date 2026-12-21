import { all, get, run, tx } from '../db.ts';
import { AppError, now, parseJson, rid } from '../util.ts';
import type { SkillPackage } from '../skill-package.ts';

export type SkillRow = { id: string; workspace_id: string; name: string; display_title: string | null; description: string; content: string; enabled: number; version: any; source: string; metadata: string; package_name: string; latest_version: string | null; created_at: string; updated_at: string };
export type SkillVersionRow = { id: string; workspace_id: string; skill_id: string; version: string; name: string; description: string; directory: string; content: string; content_size: number; content_sha256: string; archive: Buffer; created_at: string };

export function versionView(r: SkillVersionRow): any {
  return { id: r.id, type: 'skill_version', skill_id: r.skill_id, version: r.version, name: r.name, description: r.description, directory: r.directory,
    content_size: r.content_size, content_sha256: r.content_sha256, status: 'active', created_at: r.created_at, updated_at: r.created_at };
}

export function findSkill(ws: string, id: string): SkillRow {
  const s = get<SkillRow>('SELECT * FROM skills WHERE id = ? AND workspace_id = ?', id, ws);
  if (!s) throw new AppError(404, 'Skill 不存在。', { type: 'not_found_error' });
  return s;
}
export function findSkillVersion(ws: string, skillId: string, version: string): SkillVersionRow {
  findSkill(ws, skillId);
  if (!/^\d+$/.test(version)) throw new AppError(400, 'version 必须是服务端生成的全数字版本号，不能使用 latest。');
  const v = get<SkillVersionRow>('SELECT * FROM skill_versions WHERE skill_id = ? AND workspace_id = ? AND version = ?', skillId, ws, version);
  if (!v) throw new AppError(404, 'Skill 版本不存在。', { type: 'not_found_error' });
  return v;
}

function nextVersion(skillId: string): string {
  const rows = all<{ version: string }>('SELECT version FROM skill_versions WHERE skill_id = ?', skillId);
  let max = 0n; for (const r of rows) { try { const n = BigInt(r.version); if (n > max) max = n; } catch {} }
  const cand = BigInt(Date.now()) * 1000n; return (cand > max ? cand : max + 1n).toString();
}

function insertVersion(ws: string, skillId: string, pkg: SkillPackage, ts: string): SkillVersionRow {
  const version = nextVersion(skillId); const id = rid('skillver');
  run('INSERT INTO skill_versions (id, workspace_id, skill_id, version, name, description, directory, content, content_size, content_sha256, archive, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    id, ws, skillId, version, pkg.name, pkg.description, pkg.directory, pkg.manifest, pkg.contentSize, pkg.contentSha256, pkg.archive, ts);
  run('UPDATE skills SET latest_version = ?, description = ?, content = ?, version = ?, updated_at = ? WHERE id = ? AND workspace_id = ?', version, pkg.description, pkg.manifest, version, ts, skillId, ws);
  return get<SkillVersionRow>('SELECT * FROM skill_versions WHERE id = ?', id)!;
}

export function createSkill(ws: string, pkg: SkillPackage): { skill: SkillRow; version: SkillVersionRow } {
  return tx(() => {
    const id = rid('skill'); const ts = now(); const title = (pkg.displayTitle || pkg.name).trim().slice(0, 255);
    run('INSERT INTO skills (id, workspace_id, name, display_title, description, content, enabled, version, source, metadata, package_name, latest_version, created_at, updated_at) VALUES (?,?,?,?,?,?,1,1,?,?,?,?,?,?)',
      id, ws, title, title, pkg.description, pkg.manifest, 'custom', JSON.stringify(pkg.metadata || {}), pkg.name, null, ts, ts);
    const version = insertVersion(ws, id, pkg, ts);
    return { skill: get<SkillRow>('SELECT * FROM skills WHERE id = ?', id)!, version };
  });
}

export function appendSkillVersion(ws: string, skillId: string, pkg: SkillPackage): SkillVersionRow {
  return tx(() => {
    const skill = findSkill(ws, skillId);
    if (pkg.name !== skill.package_name) throw new AppError(400, 'SKILL.md frontmatter.name 在创建后不可更改：期望 ' + skill.package_name + '，收到 ' + pkg.name + '。');
    return insertVersion(ws, skillId, pkg, now());
  });
}

export type RestoreSkillResult = { skill: SkillRow; version: SkillVersionRow; restored_from: string };

/** Re-publish an immutable historical snapshot as a fresh latest version; history is append-only. */
export function restoreSkillVersion(ws: string, skillId: string, sourceVersion: string, expectedLatest: unknown): RestoreSkillResult {
  return tx(() => {
    const skill = findSkill(ws, skillId);
    if (!/^[1-9]\d*$/.test(sourceVersion)) throw new AppError(400, 'version 必须是服务端生成的数字版本号。', { type: 'invalid_request_error', code: 'invalid_skill_version' });
    if (typeof expectedLatest !== 'string' || !/^[1-9]\d*$/.test(expectedLatest)) throw new AppError(400, 'expected_latest_version 必须是当前最新版本号。', { type: 'invalid_request_error', code: 'expected_latest_version_required' });
    const source = get<SkillVersionRow>('SELECT * FROM skill_versions WHERE skill_id = ? AND workspace_id = ? AND version = ?', skill.id, ws, sourceVersion);
    if (!source) throw new AppError(404, 'Skill 版本不存在。', { type: 'not_found_error', code: 'skill_version_not_found' });
    if (expectedLatest !== skill.latest_version) throw new AppError(409, '技能最新版本已变化，请刷新版本历史后重试。', { type: 'conflict_error', code: 'skill_version_conflict' });
    if (source.version === skill.latest_version) throw new AppError(409, '该版本已经是当前最新版本，无需恢复。', { type: 'conflict_error', code: 'skill_already_latest' });
    const version = nextVersion(skillId); const id = rid('skillver'); const ts = now();
    run('INSERT INTO skill_versions (id, workspace_id, skill_id, version, name, description, directory, content, content_size, content_sha256, archive, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      id, ws, skillId, version, source.name, source.description, source.directory, source.content, source.content_size, source.content_sha256, source.archive, ts);
    const changed = run('UPDATE skills SET latest_version = ?, description = ?, content = ?, version = ?, updated_at = ? WHERE id = ? AND workspace_id = ? AND latest_version = ?',
      version, source.description, source.content, version, ts, skillId, ws, expectedLatest);
    if (changed.changes !== 1) throw new AppError(409, '技能最新版本已变化，请刷新版本历史后重试。', { type: 'conflict_error', code: 'skill_version_conflict' });
    return { skill: findSkill(ws, skillId), version: get<SkillVersionRow>('SELECT * FROM skill_versions WHERE id = ?', id)!, restored_from: source.version };
  });
}

export function deleteSkillVersion(ws: string, skillId: string, version: string): { id: string; type: string } {
  return tx(() => {
    const row = findSkillVersion(ws, skillId, version);
    run('DELETE FROM skill_versions WHERE id = ? AND workspace_id = ?', row.id, ws);
    const remaining = all<SkillVersionRow>('SELECT * FROM skill_versions WHERE skill_id = ? AND workspace_id = ?', skillId, ws);
    let latest: SkillVersionRow | null = null; let max = -1n;
    for (const r of remaining) { const n = BigInt(r.version); if (n > max) { max = n; latest = r; } }
    const ts = now();
    if (latest) run('UPDATE skills SET latest_version = ?, description = ?, content = ?, version = ?, updated_at = ? WHERE id = ? AND workspace_id = ?', latest.version, latest.description, latest.content, latest.version, ts, skillId, ws);
    else run("UPDATE skills SET latest_version = NULL, description = '', content = '', version = '0', updated_at = ? WHERE id = ? AND workspace_id = ?", ts, skillId, ws);
    return { id: version, type: 'skill_version_deleted' };
  });
}

export function deleteSkill(ws: string, skillId: string): { id: string; type: string } {
  return tx(() => {
    findSkill(ws, skillId);
    run('DELETE FROM skill_versions WHERE skill_id = ? AND workspace_id = ?', skillId, ws);
    run('DELETE FROM skills WHERE id = ? AND workspace_id = ?', skillId, ws);
    return { id: skillId, type: 'skill_deleted' };
  });
}

export function setSkillEnabled(ws: string, skillId: string, enabled: boolean): SkillRow {
  findSkill(ws, skillId);
  run('UPDATE skills SET enabled = ?, updated_at = ? WHERE id = ? AND workspace_id = ?', enabled ? 1 : 0, now(), skillId, ws);
  return findSkill(ws, skillId);
}

function badBinding(message: string): AppError { return new AppError(400, message, { type: 'invalid_request_error' }); }

/** Validate and normalize Agent.skills at write time. Legacy console strings are accepted. */
export function normalizeSkillBindings(ws: string, input: any): any[] {
  if (!Array.isArray(input)) throw badBinding('skills 必须是数组。');
  const seen = new Set<string>(); const out: any[] = [];
  for (const raw of input) {
    const b: any = typeof raw === 'string' ? { type: 'custom', skill_id: raw } : raw;
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw badBinding('skills 的每一项必须是绑定对象。');
    if (b.type !== 'custom') throw badBinding('不支持的技能类型：仅支持 custom。');
    if (typeof b.skill_id !== 'string' || !b.skill_id) throw badBinding('skills[].skill_id 必填。');
    const skill = get<SkillRow>('SELECT * FROM skills WHERE id = ? AND workspace_id = ?', b.skill_id, ws);
    if (!skill) throw badBinding('绑定的 Skill 不存在：' + b.skill_id);
    let version: string | undefined;
    if (b.version !== undefined && b.version !== null && b.version !== 'latest') {
      if (typeof b.version !== 'string' || !/^\d+$/.test(b.version)) throw badBinding('skills[].version 必须为数字字符串、latest 或省略。');
      if (!get('SELECT 1 AS x FROM skill_versions WHERE skill_id = ? AND workspace_id = ? AND version = ?', skill.id, ws, b.version)) throw badBinding('绑定的 Skill 版本不存在：' + b.skill_id + '@' + b.version);
      version = b.version;
    }
    const key = skill.id + '@' + (version || 'latest'); if (seen.has(key)) continue; seen.add(key);
    out.push({ type: 'custom', skill_id: skill.id, ...(version ? { version } : {}) });
  }
  return out;
}

export type ResolvedSkill = { skill_id: string; version: string; name: string; description: string; directory: string; manifest: string; content_sha256: string };

/** Host-side immutable archive bytes for installing the resolved version into a sandbox. */
export function skillArchive(ws: string, skillId: string, version: string): Buffer {
  // node:sqlite returns BLOB columns as Uint8Array; normalize to Buffer for archive streaming.
  const row = findSkillVersion(ws, skillId, version); return Buffer.from(row.archive);
}

/** Resolve Agent bindings for one turn. Omitted versions follow latest at turn start; pinned versions stay immutable. */
export function resolveBoundSkills(ws: string, bindings: any): ResolvedSkill[] {
  if (!Array.isArray(bindings)) return [];
  const out: ResolvedSkill[] = []; const seen = new Set<string>();
  for (const raw of bindings) {
    const b: any = typeof raw === 'string' ? { skill_id: raw } : raw; if (!b || typeof b !== 'object') continue;
    if (b.type !== undefined && b.type !== 'custom') continue;
    const skill = get<SkillRow>('SELECT * FROM skills WHERE id = ? AND workspace_id = ? AND enabled = 1', b.skill_id, ws); if (!skill) continue;
    const version = typeof b.version === 'string' && b.version !== 'latest' ? b.version : skill.latest_version; if (!version) continue;
    if (!/^\d+$/.test(version)) continue;
    const row = get<SkillVersionRow>('SELECT * FROM skill_versions WHERE skill_id = ? AND workspace_id = ? AND version = ?', skill.id, ws, version); if (!row) continue;
    const key = skill.id + '@' + version; if (seen.has(key)) continue; seen.add(key);
    out.push({ skill_id: skill.id, version, name: row.name, description: row.description, directory: row.directory, manifest: row.content, content_sha256: row.content_sha256 });
  }
  return out;
}

export function publicSkillView(s: SkillRow): any {
  const latest = s.latest_version ? get<SkillVersionRow>('SELECT * FROM skill_versions WHERE skill_id = ? AND workspace_id = ? AND version = ?', s.id, s.workspace_id, s.latest_version) : undefined;
  const title = s.display_title || s.name;
  return { id: s.id, type: 'skill', display_title: title, source: s.source || 'custom', latest_version: s.latest_version || null,
    // Console extension: stable skill identifier from SKILL.md, distinct from the display title.
    package_name: s.package_name || '',
    metadata: parseJson<Record<string, any>>(s.metadata, {}), created_at: s.created_at, updated_at: s.updated_at,
    // Additional Console fields for editing and display.
    name: title, description: latest?.description || '', content: latest?.content || '', enabled: !!s.enabled, version: s.latest_version || null };
}
