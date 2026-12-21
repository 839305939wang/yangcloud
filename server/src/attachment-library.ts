import { all } from './db.ts';
import type { AttachmentRow, AttachmentReferenceSession } from './attachments.ts';
import { attachmentReferenceIndex } from './attachments.ts';
import { pageInfo, type PageInfo } from './http.ts';

/** Console library card page size; the API also accepts smaller pages for programmatic checks. */
export const ATTACHMENT_LIBRARY_DEFAULT_PAGE_SIZE = 12;
export const ATTACHMENT_LIBRARY_MAX_PAGE_SIZE = 48;
export const ATTACHMENT_LIBRARY_MAX_QUERY_CHARS = 120;
export const ATTACHMENT_LIBRARY_REFERENCE_PREVIEW = 3;

export type AttachmentLibraryState = 'all' | 'referenced' | 'unreferenced';
export type AttachmentLibraryItem = {
  id: string; filename: string; mime_type: string; size_bytes: number; width: number; height: number; sha256: string; created_at: string;
  content_url: string; state: 'referenced' | 'unreferenced'; reference_count: number;
  references: AttachmentReferenceSession[]; references_truncated: boolean;
};
export type AttachmentLibrarySummary = { total: number; referenced: number; unreferenced: number; total_bytes: number };
export type AttachmentLibraryPage = {
  data: AttachmentLibraryItem[]; pagination: PageInfo; state: AttachmentLibraryState; q: string; summary: AttachmentLibrarySummary;
};

/** Read-only workspace inventory. References come from parsed image/file blocks in durable user history;
 * an ID merely mentioned in text never marks an upload as used. Summary is independent of q/state. */
export function listWorkspaceAttachments(workspaceId: string, input: { page: number; pageSize: number; state: AttachmentLibraryState; q: string }): AttachmentLibraryPage {
  const rows = all<AttachmentRow>(
    'SELECT id, filename, mime_type, size_bytes, width, height, sha256, created_at FROM attachments WHERE workspace_id = ? ORDER BY created_at DESC, rowid DESC', workspaceId);
  const references = attachmentReferenceIndex(workspaceId);
  const enriched = rows.map(row => {
    const refs = references.get(row.id) || [];
    return { row, refs, state: refs.length ? 'referenced' as const : 'unreferenced' as const };
  });
  const referenced = enriched.filter(x => x.state === 'referenced').length;
  const summary: AttachmentLibrarySummary = { total: enriched.length, referenced, unreferenced: enriched.length - referenced,
    total_bytes: enriched.reduce((sum, x) => sum + Number(x.row.size_bytes), 0) };
  const needle = input.q.toLocaleLowerCase();
  const matched = enriched.filter(x => input.state === 'all' || x.state === input.state)
    .filter(x => !needle || x.row.filename.toLocaleLowerCase().includes(needle));
  const data: AttachmentLibraryItem[] = matched.slice((input.page - 1) * input.pageSize, input.page * input.pageSize).map(({ row, refs, state }) => ({
    id: row.id, filename: row.filename, mime_type: row.mime_type, size_bytes: Number(row.size_bytes), width: row.width, height: row.height,
    sha256: row.sha256, created_at: row.created_at, content_url: '/api/v1/cloud/files/' + encodeURIComponent(row.id) + '/content', state,
    reference_count: refs.length, references: refs.slice(0, ATTACHMENT_LIBRARY_REFERENCE_PREVIEW), references_truncated: refs.length > ATTACHMENT_LIBRARY_REFERENCE_PREVIEW,
  }));
  return { data, pagination: pageInfo(matched.length, input.page, input.pageSize), state: input.state, q: input.q, summary };
}
