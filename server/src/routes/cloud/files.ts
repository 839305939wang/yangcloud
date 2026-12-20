import express from 'express';
import multer from 'multer';
import { AppError } from '../../util.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { MAX_IMAGE_BYTES, attachmentBytes, createAttachment, getAttachment, publicAttachment } from '../../attachments.ts';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 8, fieldSize: 16 * 1024, parts: 12, headerPairs: 200 } });

/** Qoder-compatible workspace Files API for image upload and content retrieval. */
export function registerFileRoutes(router: express.Router): void {
  router.post('/files', (req, res, next) => {
    upload.single('file')(req, res, (uploadErr: any) => {
      try {
        if (uploadErr) {
          if (uploadErr.code === 'LIMIT_FILE_SIZE') throw new AppError(413, '图片超过大小上限（' + MAX_IMAGE_BYTES + ' 字节）。', { type: 'request_too_large_error', code: 'image_too_large' });
          if (uploadErr instanceof multer.MulterError) throw new AppError(400, '无效的 multipart 上传：' + uploadErr.message + '。', { code: 'invalid_multipart' });
          throw new AppError(400, '无效的上传请求：' + String(uploadErr?.message || uploadErr), { code: 'invalid_multipart' });
        }
        if (!req.is('multipart/form-data')) throw new AppError(400, '必须使用 multipart/form-data，并在 file 字段上传一张图片。', { code: 'invalid_multipart' });
        const file = req.file;
        if (!file || !file.buffer) throw new AppError(400, '缺少 file 图片文件。', { code: 'missing_file' });
        const row = createAttachment(currentWorkspaceId(), file.originalname, file.buffer);
        res.status(201).json(publicAttachment(row));
      } catch (e) { next(e); }
    });
  });
  router.get('/files/:id', (req, res) => {
    const row = getAttachment(currentWorkspaceId(), req.params.id);
    if (!row) throw new AppError(404, '附件不存在。', { type: 'not_found_error', code: 'attachment_not_found' });
    res.json(publicAttachment(row));
  });
  router.get('/files/:id/content', (req, res) => {
    const ws = currentWorkspaceId(); const row = getAttachment(ws, req.params.id);
    if (!row) throw new AppError(404, '附件不存在。', { type: 'not_found_error', code: 'attachment_not_found' });
    const bytes = attachmentBytes(row);
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', "inline; filename*=UTF-8''" + encodeURIComponent(row.filename));
    res.setHeader('ETag', '"' + row.sha256 + '"');
    res.setHeader('Cache-Control', 'private, no-cache');
    res.end(bytes);
  });
}
