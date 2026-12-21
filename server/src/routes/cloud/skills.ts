import express from 'express';
import multer from 'multer';
import { all, get } from '../../db.ts';
import { err, B, qs, paging, paged, existsOr404 } from '../../http.ts';
import { publicSkill } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { AppError } from '../../util.ts';
import { escapeLike } from '../../util.ts';
import { readSkillUpload, SkillPackageError, SKILL_ARCHIVE_MAX } from '../../skill-package.ts';
import { appendSkillVersion, createSkill, deleteSkill, deleteSkillVersion, findSkill, findSkillVersion, publicSkillView, restoreSkillVersion, setSkillEnabled, versionView } from '../../services/skill-service.ts';

const upload = multer({ storage: multer.memoryStorage(), preservePath: true, limits: { fileSize: SKILL_ARCHIVE_MAX, files: 1000, fields: 20, fieldSize: 1024 * 1024, parts: 1100, headerPairs: 2000 } });

function withUpload(req: express.Request, res: express.Response, next: express.NextFunction, handler: () => Promise<void> | void): void {
  upload.any()(req, res, (uploadErr: any) => {
    try {
      if (uploadErr) {
        if (uploadErr.code === 'LIMIT_FILE_SIZE' || uploadErr.code === 'LIMIT_FIELD_VALUE') throw new AppError(413, '技能包或表单项超过大小上限。', { type: 'request_too_large_error' });
        if (uploadErr instanceof multer.MulterError) throw new AppError(400, '无效的 multipart 上传：' + uploadErr.message + '（' + uploadErr.code + '）。');
        throw new AppError(400, '无效的 multipart 上传：' + (uploadErr?.message || String(uploadErr)));
      }
      const result = handler();
      if (result && typeof (result as any).then === 'function') (result as Promise<void>).catch(next);
    } catch (e) { next(e); }
  });
}

function uploadedParts(req: express.Request): { originalname: string; buffer: Buffer }[] {
  if (!req.is('multipart/form-data')) throw new AppError(400, '必须使用 multipart/form-data，并在 files 字段上传技能 ZIP 或裸文件树。');
  const files = (Array.isArray(req.files) ? req.files : []) as Express.Multer.File[];
  let parts = files.filter(f => f.fieldname === 'files');
  if (!parts.length) parts = files.filter(f => f.fieldname === 'file'); // documented deprecated single-zip alias
  const partsCount = files.filter(f => f.fieldname === 'files' || f.fieldname === 'file').length;
  if (partsCount > 0 && parts.length === 0) throw new AppError(400, '缺少 files 字段。');
  if (parts.some(f => !f.buffer || !f.originalname)) throw new AppError(400, '上传文件为空或缺少文件名。');
  return parts.map(f => ({ originalname: f.originalname, buffer: f.buffer }));
}

function uploadedFields(req: express.Request): { display_title?: string; metadata?: string } {
  const b = B(req); const out: { display_title?: string; metadata?: string } = {};
  if (b.display_title !== undefined) { if (typeof b.display_title !== 'string') throw new AppError(400, 'display_title 必须是字符串。'); out.display_title = b.display_title; }
  if (b.metadata !== undefined) { if (typeof b.metadata !== 'string') throw new AppError(400, 'metadata 必须是 JSON 对象字符串。'); out.metadata = b.metadata; }
  return out;
}

export function registerSkillRoutes(router: express.Router): void {
  router.get('/skills', (req, res) => {
    const p = paging(req); const ws = currentWorkspaceId(); const where: string[] = ['workspace_id = ?']; const args: any[] = [ws];
    const source = qs(req, 'source'); if (source !== undefined) { if (source !== 'custom' && source !== 'builtin') throw err(400, 'source 只能是 custom 或 builtin。'); where.push('source = ?'); args.push(source); }
    const prefix = qs(req, 'display_title') ?? qs(req, 'name'); if (prefix !== undefined && prefix !== '') { where.push("display_title LIKE ? ESCAPE '!'"); args.push(escapeLike(prefix) + '%'); }
    if (qs(req, 'after_id') !== undefined || qs(req, 'before_id') !== undefined) throw err(400, 'after_id/before_id 游标已废弃；请使用 page 游标。');
    const total = get<any>('SELECT COUNT(*) AS n FROM skills WHERE ' + where.join(' AND '), ...args)?.n || 0;
    const rows = all<any>('SELECT * FROM skills WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
    const r = paged(rows.map(publicSkill), total, p); // page-based cursor; first_id/last_id kept as documented legacy aliases
    res.json(r);
  });

  router.post('/skills', (req, res, next) => withUpload(req, res, next, async () => {
    const pkg = await readSkillUpload(uploadedParts(req), uploadedFields(req)); const result = createSkill(currentWorkspaceId(), pkg);
    res.status(201).json(publicSkill(result.skill));
  }));

  router.get('/skills/:id/versions', (req, res) => {
    const ws = currentWorkspaceId(); findSkill(ws, req.params.id);
    let limit = 20; if (req.query.limit !== undefined) { const n = Number(qs(req, 'limit')); if (!Number.isInteger(n) || n < 1 || n > 1000) throw err(400, 'limit 必须是 1–1000 的整数。'); limit = n; }
    let offset = 0; const page = qs(req, 'page'); if (page !== undefined && page !== '') { if (!/^\d+$/.test(page) || !Number.isSafeInteger(Number(page))) throw err(400, '无效的 page 游标。'); offset = Number(page); }
    const total = get<any>('SELECT COUNT(*) AS n FROM skill_versions WHERE skill_id = ? AND workspace_id = ?', req.params.id, ws)?.n || 0;
    const rows = all<any>('SELECT * FROM skill_versions WHERE skill_id = ? AND workspace_id = ? ORDER BY length(version) DESC, version DESC LIMIT ? OFFSET ?', req.params.id, ws, limit, offset);
    res.json({ data: rows.map(versionView), has_more: offset + rows.length < total, next_page: offset + rows.length < total ? String(offset + rows.length) : null });
  });

  router.post('/skills/:id/versions', (req, res, next) => withUpload(req, res, next, async () => {
    const ws = currentWorkspaceId(); findSkill(ws, req.params.id); const pkg = await readSkillUpload(uploadedParts(req), uploadedFields(req));
    res.status(201).json(versionView(appendSkillVersion(ws, req.params.id, pkg)));
  }));

  // Restore a historical package into a brand-new immutable version without modifying older snapshots.
  router.post('/skills/:id/versions/:version/restore', (req, res) => {
    const ws = currentWorkspaceId(); const body = B(req);
    const result = restoreSkillVersion(ws, req.params.id, req.params.version, body.expected_latest_version);
    res.status(200).json({ data: publicSkillView(result.skill), version: versionView(result.version), restored_from: result.restored_from });
  });

  router.get('/skills/:id/versions/:version/content', (req, res) => {
    const ws = currentWorkspaceId(); const row = findSkillVersion(ws, req.params.id, req.params.version);
    res.setHeader('Content-Type', 'application/zip'); res.setHeader('Content-Disposition', 'attachment; filename="' + row.directory + '-' + row.version + '.zip"'); res.setHeader('Content-Length', String(row.archive.length));
    res.status(200).end(row.archive);
  });

  router.get('/skills/:id/versions/:version', (req, res) => { res.json(versionView(findSkillVersion(currentWorkspaceId(), req.params.id, req.params.version))); });
  router.delete('/skills/:id/versions/:version', (req, res) => { res.json(deleteSkillVersion(currentWorkspaceId(), req.params.id, req.params.version)); });

  // Console extension: enable/disable is separate from immutable version content.
  router.post('/skills/:id', (req, res) => {
    const b = B(req); if (typeof b.enabled !== 'boolean') throw err(400, '仅支持通过 enabled（布尔值）启停技能；内容更新请创建新版本。');
    res.json(publicSkill(setSkillEnabled(currentWorkspaceId(), req.params.id, b.enabled)));
  });

  router.delete('/skills/:id', (req, res) => { res.json(deleteSkill(currentWorkspaceId(), req.params.id)); });
  router.get('/skills/:id', (req, res) => { res.json(publicSkill(findSkill(currentWorkspaceId(), req.params.id))); });
}
