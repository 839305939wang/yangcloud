import express from 'express';
import { AppError } from '../../util.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { deleteAttachment } from '../../attachments.ts';
import { listWorkspaceAttachments, ATTACHMENT_LIBRARY_DEFAULT_PAGE_SIZE, ATTACHMENT_LIBRARY_MAX_PAGE_SIZE, ATTACHMENT_LIBRARY_MAX_QUERY_CHARS, type AttachmentLibraryState } from '../../attachment-library.ts';
import { consolePaging, qs, searchTerm } from '../../http.ts';

/** Console BFF for a workspace's retained image originals. Same tenant authentication and CSRF boundary as other console routes. */
export function registerAttachmentLibraryRoutes(router: express.Router): void {
  router.get('/attachments', (req, res) => {
    const state = qs(req, 'state') ?? 'all';
    if (state !== 'all' && state !== 'referenced' && state !== 'unreferenced') {
      throw new AppError(400, 'state 必须是 all、referenced 或 unreferenced。', { code: 'invalid_attachment_state' });
    }
    const p = consolePaging(req, ATTACHMENT_LIBRARY_DEFAULT_PAGE_SIZE, ATTACHMENT_LIBRARY_MAX_PAGE_SIZE);
    const q = searchTerm(req, ATTACHMENT_LIBRARY_MAX_QUERY_CHARS);
    res.json(listWorkspaceAttachments(currentWorkspaceId(), { page: p.page, pageSize: p.pageSize, state: state as AttachmentLibraryState, q }));
  });
  router.delete('/attachments/:id', (req, res) => {
    const outcome = deleteAttachment(currentWorkspaceId(), req.params.id);
    if (outcome === 'not_found') throw new AppError(404, '附件不存在。', { type: 'not_found_error', code: 'attachment_not_found' });
    if (outcome === 'referenced') throw new AppError(409, '图片附件已被会话记录引用，不能删除。', { type: 'conflict_error', code: 'attachment_in_use' });
    res.json({ id: req.params.id, deleted: true });
  });
}
