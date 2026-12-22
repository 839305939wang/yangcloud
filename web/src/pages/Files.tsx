import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Archive, CheckCircle2, ChevronRight, Download, Eye, FileText, Folder, FolderOpen, HardDrive, History, Pencil, Plus, RefreshCw, RotateCcw, Save, Search, Trash2, Upload } from 'lucide-react';
import { cloudApi, consoleApi, clearConsoleFileHistory, deleteConsoleFile, deleteConsoleFileHistory, downloadConsoleFile, errorMessage, getConsoleFileContentSearch, getConsoleFileHistory, getConsoleFileHistoryPreview, moveConsoleFile, restoreConsoleFileHistory, uploadConsoleFile, writeConsoleFile } from '../api';
import type { ConsoleFileHistoryEntry, ConsoleFileHistoryReason, ConsoleFileHistoryPreview, ConsoleFileSearchResponse, ConsoleFileHistoryResponse } from '../api';
import type { FileEntry, PageResponse, Session } from '../types';
import { Button, ConfirmModal, EmptyState, Field, Modal, PageHeader, Pagination, Pill, Select, cx, useDebouncedValue, usePagedQuery } from '../components';
import { num, timeAgo } from '../util';
import { useUnsavedChanges } from '../unsaved';
import { normalizeWorkspaceFilePath } from '../workspacePath';

type FileRead = { path: string; content: string; size: number; binary: boolean; truncated: boolean; revision: string; session_id: string };
type FileConflict = { kind: 'save' | 'delete'; message: string };
const UPLOAD_MAX_BYTES = 32 * 1024 * 1024;
function parentDirectory(filePath: string): string { const slash = filePath.lastIndexOf('/'); return slash > 0 ? filePath.slice(0, slash) : ''; }
function normalizeUploadDir(value: string): string { return value.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/'); }

function fileSize(n: number): string { if (n < 1024) return n + ' B'; if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'; return (n / 1024 / 1024).toFixed(1) + ' MB'; }
function capacitySize(n: number): string { return (n / 1024 / 1024).toFixed(n % (1024 * 1024) === 0 ? 0 : 1) + ' MiB'; }
const HISTORY_REASON_META: Record<ConsoleFileHistoryReason, { label: string; tone: 'slate' | 'green' | 'violet' | 'amber' | 'blue' }> = {
  write: { label: '保存前版本', tone: 'slate' }, delete: { label: '删除前版本', tone: 'amber' }, upload: { label: '上传覆盖前', tone: 'blue' }, move: { label: '移动覆盖前', tone: 'violet' }, sync: { label: '智能体写回前', tone: 'green' },
};

export default function FilesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionParam = searchParams.get('session') || '';
  const filePathParam = searchParams.get('path') || '';
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [selectedPath, setSelectedPath] = useState('');
  const [file, setFile] = useState<FileRead | null>(null);
  const [editorValue, setEditorValue] = useState('');
  const [fileLoading, setFileLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [archiveNotice, setArchiveNotice] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const archiveNoticeRef = useRef<HTMLDivElement>(null);
  const archiveErrorRef = useRef<HTMLDivElement>(null);
  const [fileNotice, setFileNotice] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDir, setUploadDir] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadConflict, setUploadConflict] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveFrom, setMoveFrom] = useState('');
  const [moveTo, setMoveTo] = useState('');
  const [moveError, setMoveError] = useState('');
  const [moveConflict, setMoveConflict] = useState(false);
  const [moving, setMoving] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [fileError, setFileError] = useState('');
  const [fileConflict, setFileConflict] = useState<FileConflict | null>(null);
  const [reloading, setReloading] = useState(false);
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false);
  const [overwriteConfirmOpen, setOverwriteConfirmOpen] = useState(false);
  const [refreshConfirmOpen, setRefreshConfirmOpen] = useState(false);
  const conflictRef = useRef<HTMLDivElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyRestoringId, setHistoryRestoringId] = useState<string | null>(null);
  const [historyCleaning, setHistoryCleaning] = useState(false);
  const [historyCleanupTarget, setHistoryCleanupTarget] = useState<{ kind: 'one'; entry: ConsoleFileHistoryEntry } | { kind: 'all'; count: number } | null>(null);
  const [historyNotice, setHistoryNotice] = useState('');
  const historyErrorRef = useRef<HTMLDivElement>(null);
  const historyNoticeRef = useRef<HTMLDivElement>(null);
  const [historyPreviewEntry, setHistoryPreviewEntry] = useState<ConsoleFileHistoryEntry | null>(null);
  const [historyPreviewData, setHistoryPreviewData] = useState<ConsoleFileHistoryPreview | null>(null);
  const [historyPreviewLoading, setHistoryPreviewLoading] = useState(false);
  const [historyPreviewError, setHistoryPreviewError] = useState('');
  const [historyPreviewNotice, setHistoryPreviewNotice] = useState('');
  const [historyDownloadingId, setHistoryDownloadingId] = useState<string | null>(null);
  const historyPreviewErrorRef = useRef<HTMLDivElement>(null);
  const historyPreviewNoticeRef = useRef<HTMLDivElement>(null);
  const historyPreviewRequestRef = useRef(0);
  const historyDownloadTokenRef = useRef(0);
  const selectedPathRef = useRef(selectedPath);
  selectedPathRef.current = selectedPath;
  const [newOpen, setNewOpen] = useState(false);
  const [newPath, setNewPath] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newError, setNewError] = useState('');
  const [creating, setCreating] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [filter, setFilter] = useState('');
  const [searchMode, setSearchMode] = useState<'path' | 'content'>('path');
  const [contentQuery, setContentQuery] = useState('');
  const debouncedContentQuery = useDebouncedValue(contentQuery.trim());
  const [contentPage, setContentPage] = useState(1);
  const [contentPageSize, setContentPageSize] = useState(10);
  const [contentResult, setContentResult] = useState<ConsoleFileSearchResponse | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState('');
  const [contentReload, setContentReload] = useState(0);
  const [pendingSwitch, setPendingSwitch] = useState<{ kind: 'file'; path: string } | { kind: 'session'; id: string } | { kind: 'new' } | { kind: 'upload' } | { kind: 'move' } | { kind: 'history'; entry: ConsoleFileHistoryEntry } | null>(null);
  const debouncedFilter = useDebouncedValue(filter.trim());
  const filesPaged = usePagedQuery<FileEntry>((page, size, signal) => sessionParam
    ? consoleApi<PageResponse<FileEntry>>('/files?session_id=' + encodeURIComponent(sessionParam) + '&page=' + page + '&page_size=' + size + (debouncedFilter ? '&q=' + encodeURIComponent(debouncedFilter) : ''), { signal })
    : Promise.resolve({ data: [], pagination: { page: 1, page_size: size, total: 0, total_pages: 1, has_previous: false, has_next: false } }), [sessionParam, debouncedFilter, epoch], 20);
  const historyPaged = usePagedQuery<ConsoleFileHistoryEntry, ConsoleFileHistoryResponse>((page, size, signal) => historyOpen && sessionParam
    ? getConsoleFileHistory(sessionParam, page, size, signal)
    : Promise.resolve({ data: [], pagination: { page: 1, page_size: size, total: 0, total_pages: 1, has_previous: false, has_next: false }, retention: { max_entries: 0, max_bytes: 0, max_file_bytes: 0 } }), [sessionParam, epoch, historyOpen], 5);
  const historyEntries = historyPaged.data.filter(entry => entry.session_id === sessionParam);
  const historyRetention = historyPaged.response?.retention;
  const historyLoading = historyPaged.loading && !historyPaged.response;
  const historyAlert = historyError || historyPaged.error;
  const files = filesPaged.data;
  const filesLoading = filesPaged.loading && !filesPaged.response;
  const filingError = filesPaged.error;
  const totalFiles = filesPaged.pagination?.total ?? 0;

  const currentSession = sessions.find(s => s.id === sessionParam) || null;
  const historyPreviewMeta = historyPreviewData ? HISTORY_REASON_META[historyPreviewData.reason] || { label: historyPreviewData.reason, tone: 'slate' as const } : null;

  useEffect(() => {
    let alive = true;
    cloudApi<{ data: Session[] }>('/sessions?limit=100&order=desc&include_archived=true').then(res => { if (alive) { setSessions(res.data || []); setSessionsLoaded(true); } }).catch(e => { if (alive) { setSessions([]); setSessionsLoaded(true); } });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!sessionsLoaded) return;
    if (sessions.length === 0) return;
    if (!sessionParam || !sessions.some(s => s.id === sessionParam)) { const next = new URLSearchParams(searchParams); next.set('session', sessions[0].id); setSearchParams(next, { replace: true }); }
  }, [sessionsLoaded, sessions, sessionParam, searchParams, setSearchParams]);

  useEffect(() => { setSelectedPath(''); setFile(null); setFilter(''); setSearchMode('path'); setContentQuery(''); setContentPage(1); setContentPageSize(10); setContentResult(null); setContentLoading(false); setContentError(''); setHistoryOpen(false); setHistoryError(''); setHistoryRestoringId(null); setHistoryCleaning(false); setHistoryCleanupTarget(null); setHistoryNotice(''); clearHistoryPreview(); historyDownloadTokenRef.current += 1; setHistoryDownloadingId(null); setArchiveNotice(''); setArchiveError(''); filesPaged.setPage(1); }, [sessionParam]);

  // Timeline file links use an optional one-shot `path` hint. Consume it after the session
  // is validated so switching workspace never carries a stale file selection into another session.
  useEffect(() => {
    if (!filePathParam || !sessionsLoaded || !sessions.some(s => s.id === sessionParam)) return;
    const requested = normalizeWorkspaceFilePath(filePathParam);
    const next = new URLSearchParams(searchParams); next.delete('path'); setSearchParams(next, { replace: true });
    if (!requested || archiving) return;
    if (dirty) { setPendingSwitch({ kind: 'file', path: requested }); return; }
    setFileNotice(''); setSelectedPath(requested);
  }, [filePathParam, sessionsLoaded, sessions, sessionParam]);

  useEffect(() => {
    if (searchMode !== 'content' || !sessionParam || !debouncedContentQuery) { setContentResult(null); setContentLoading(false); setContentError(''); return; }
    const controller = new AbortController(); let alive = true;
    setContentLoading(true); setContentError('');
    getConsoleFileContentSearch(sessionParam, debouncedContentQuery, contentPage, contentPageSize, controller.signal).then(result => {
      if (alive) setContentResult(result);
    }).catch(e => {
      if (alive && !controller.signal.aborted) { setContentResult(null); setContentError(errorMessage(e)); }
    }).finally(() => { if (alive) setContentLoading(false); });
    return () => { alive = false; controller.abort(); };
  }, [sessionParam, searchMode, debouncedContentQuery, contentPage, contentPageSize, epoch, contentReload]);

  useEffect(() => {
    if (!sessionParam || !selectedPath) { setFile(null); setEditorValue(''); setFileError(''); setFileConflict(null); return; }
    let alive = true; setFileLoading(true); setFileError(''); setFileConflict(null); setDownloadNotice('');
    consoleApi<FileRead>('/files/read?session_id=' + encodeURIComponent(sessionParam) + '&path=' + encodeURIComponent(selectedPath)).then(res => { if (alive) { setFile(res); setEditorValue(res.content || ''); } }).catch(e => { if (alive) { setFileError(errorMessage(e)); setFile(null); } }).finally(() => { if (alive) setFileLoading(false); });
    return () => { alive = false; };
  }, [sessionParam, selectedPath, epoch]);

  useEffect(() => { if (fileConflict) conflictRef.current?.focus({ preventScroll: true }); }, [fileConflict]);
  useEffect(() => { if (archiveError) archiveErrorRef.current?.focus({ preventScroll: true }); }, [archiveError]);
  useEffect(() => { if (archiveNotice) archiveNoticeRef.current?.focus({ preventScroll: true }); }, [archiveNotice]);
  useEffect(() => { setArchiveNotice(''); setArchiveError(''); }, [epoch, selectedPath]);
  useEffect(() => { if (historyAlert && historyOpen) historyErrorRef.current?.focus(); }, [historyAlert, historyOpen]);
  useEffect(() => { if (historyNotice && !historyCleaning && historyOpen) historyNoticeRef.current?.focus({ preventScroll: true }); }, [historyNotice, historyCleaning, historyOpen]);
  useEffect(() => { if (historyPreviewError && historyPreviewEntry) historyPreviewErrorRef.current?.focus({ preventScroll: true }); }, [historyPreviewError, historyPreviewEntry]);
  useEffect(() => { if (historyPreviewNotice && historyPreviewEntry) historyPreviewNoticeRef.current?.focus({ preventScroll: true }); }, [historyPreviewNotice, historyPreviewEntry]);
  useEffect(() => () => { historyPreviewRequestRef.current += 1; historyDownloadTokenRef.current += 1; }, []);

  const dirty = !!file && editorValue !== file.content;
  const readOnly = !!file && (file.binary || file.truncated);
  const archiveBlocked = archiving || saving || uploading || moving || creating || deleting || downloading || reloading || !!historyRestoringId || historyCleaning;
  const newDirty = newOpen && (newPath.length > 0 || newContent.length > 0);
  const uploadDirectory = normalizeUploadDir(uploadDir);
  const uploadPreview = uploadFile ? (uploadDirectory ? uploadDirectory + '/' : '') + uploadFile.name : '';
  const releaseFile = useUnsavedChanges(dirty, {
    title: '放弃未保存的文件修改？',
    description: <>文件 <b>{file?.path}</b> 的修改还没有保存。离开后这些修改会丢失，且无法从工作区恢复。</>,
    confirmLabel: '放弃修改并离开',
  });
  const releaseNew = useUnsavedChanges(newDirty, {
    title: '放弃新建文件的内容？',
    description: '填写的文件路径或初始内容还没有保存。离开后不会在当前工作区创建这个文件。',
    confirmLabel: '放弃新文件并离开',
  });

  function chooseSession(id: string) { if (id === sessionParam || archiving) return; if (dirty) { setPendingSwitch({ kind: 'session', id }); return; } setFileNotice(''); const next = new URLSearchParams(searchParams); next.set('session', id); filesPaged.setPage(1); filesPaged.setPageSize(filesPaged.pageSize); setSearchParams(next); }
  function chooseFile(path: string) { if (path === selectedPath || archiving) return; if (dirty) { setPendingSwitch({ kind: 'file', path }); return; } setFileNotice(''); setSelectedPath(path); }
  function openNewFile() { if (archiving) return; if (dirty) { setPendingSwitch({ kind: 'new' }); return; } setNewPath(''); setNewContent(''); setNewError(''); setNewOpen(true); }
  function beginUpload(): void { setUploadFile(null); setUploadDir(parentDirectory(selectedPath)); setUploadError(''); setUploadConflict(false); setFileNotice(''); setDownloadNotice(''); setUploadOpen(true); }
  function openUpload(): void { if (!sessionParam || saving || archiving) return; if (dirty) { setPendingSwitch({ kind: 'upload' }); return; } beginUpload(); }
  function beginMove(): void { if (!file) return; setMoveFrom(file.path); setMoveTo(file.path); setMoveError(''); setMoveConflict(false); setFileNotice(''); setDownloadNotice(''); setMoveOpen(true); }
  function openMove(): void { if (!file || saving || downloading || moving || archiving) return; if (dirty) { setPendingSwitch({ kind: 'move' }); return; } beginMove(); }
  function closeMove(): void { if (moving) return; setMoveOpen(false); setMoveError(''); setMoveConflict(false); }
  function clearHistoryPreview(): void {
    historyPreviewRequestRef.current += 1;
    setHistoryPreviewEntry(null); setHistoryPreviewData(null); setHistoryPreviewLoading(false); setHistoryPreviewError(''); setHistoryPreviewNotice('');
  }
  function openHistory(): void { if (!sessionParam || archiving || saving || downloading || creating || deleting || moving || uploading || reloading || historyRestoringId || historyCleaning) return; setHistoryError(''); setHistoryNotice(''); setHistoryCleanupTarget(null); historyPaged.setPage(1); setHistoryOpen(true); }
  function closeHistory(): void { if (historyRestoringId || historyCleaning || historyDownloadingId) return; clearHistoryPreview(); setHistoryOpen(false); setHistoryError(''); setHistoryNotice(''); setHistoryCleanupTarget(null); }
  function openHistoryPreview(entry: ConsoleFileHistoryEntry): void {
    if (!sessionParam || !historyOpen || historyRestoringId || historyCleaning || historyCleanupTarget || historyDownloadingId || historyPaged.loading) return;
    const request = historyPreviewRequestRef.current + 1;
    historyPreviewRequestRef.current = request;
    setHistoryPreviewEntry(entry); setHistoryPreviewData(null); setHistoryPreviewError(''); setHistoryPreviewNotice(''); setHistoryPreviewLoading(true);
    getConsoleFileHistoryPreview(sessionParam, entry.id).then(data => {
      if (historyPreviewRequestRef.current === request) setHistoryPreviewData(data);
    }).catch(e => {
      if (historyPreviewRequestRef.current === request) setHistoryPreviewError(errorMessage(e));
    }).finally(() => {
      if (historyPreviewRequestRef.current === request) setHistoryPreviewLoading(false);
    });
  }
  function closeHistoryPreview(): void { if (historyDownloadingId) return; clearHistoryPreview(); }
  async function downloadHistory(entry: ConsoleFileHistoryEntry, surface: 'list' | 'preview'): Promise<void> {
    if (!sessionParam || historyDownloadingId) return;
    const token = historyDownloadTokenRef.current + 1;
    historyDownloadTokenRef.current = token;
    setHistoryDownloadingId(entry.id);
    if (surface === 'preview') { setHistoryPreviewError(''); setHistoryPreviewNotice(''); }
    else { setHistoryError(''); setHistoryNotice(''); }
    try {
      const result = await downloadConsoleFile('/files/history/' + encodeURIComponent(entry.id) + '/download?session_id=' + encodeURIComponent(sessionParam), entry.path.split('/').pop() || 'download');
      if (historyDownloadTokenRef.current !== token) return;
      const message = '已下载 ' + result.filename + '（' + fileSize(result.bytes) + '）';
      if (surface === 'preview') setHistoryPreviewNotice(message); else setHistoryNotice(message);
    } catch (e) {
      if (historyDownloadTokenRef.current !== token) return;
      const message = errorMessage(e);
      if (surface === 'preview') setHistoryPreviewError(message); else setHistoryError(message);
    } finally {
      if (historyDownloadTokenRef.current === token) setHistoryDownloadingId(null);
    }
  }
  function requestRestoreHistory(entry: ConsoleFileHistoryEntry): void { if (!sessionParam || historyRestoringId || historyCleaning || !!historyDownloadingId || historyCleanupTarget || historyPaged.loading || saving || downloading || creating || deleting || moving || uploading || reloading) return; setHistoryError(''); setHistoryNotice(''); if (dirty) { setPendingSwitch({ kind: 'history', entry }); return; } void restoreHistoryNow(entry); }
  async function restoreHistoryNow(entry: ConsoleFileHistoryEntry): Promise<void> {
    if (!sessionParam || historyRestoringId) return;
    setHistoryRestoringId(entry.id); setHistoryError('');
    try {
      const result = await restoreConsoleFileHistory(sessionParam, entry.id);
      releaseFile(); setHistoryOpen(false); setHistoryError(''); setPendingSwitch(null); setFilter(''); filesPaged.setPage(1); filesPaged.setPageSize(filesPaged.pageSize);
      setFileNotice('已从恢复点创建副本 ' + result.path + '（' + fileSize(result.size) + '）'); setDownloadNotice(''); setFileError(''); setFileConflict(null); setEpoch(e => e + 1); setSelectedPath(result.path);
    } catch (e) { setHistoryError(errorMessage(e)); }
    finally { setHistoryRestoringId(null); }
  }
  function requestDeleteHistory(entry: ConsoleFileHistoryEntry): void {
    if (!sessionParam || historyCleaning || historyRestoringId || historyDownloadingId || historyPaged.loading) return;
    setHistoryError(''); setHistoryNotice(''); setHistoryCleanupTarget({ kind: 'one', entry });
  }
  function requestClearHistory(): void {
    if (!sessionParam || historyCleaning || historyRestoringId || historyDownloadingId || historyPaged.loading) return;
    const count = historyPaged.pagination?.total ?? 0; if (count <= 0) return;
    setHistoryError(''); setHistoryNotice(''); setHistoryCleanupTarget({ kind: 'all', count });
  }
  function cancelHistoryCleanup(): void { if (!historyCleaning) setHistoryCleanupTarget(null); }
  async function confirmHistoryCleanup(): Promise<void> {
    if (!sessionParam || historyCleaning || historyRestoringId || !historyCleanupTarget) return;
    const target = historyCleanupTarget; setHistoryCleaning(true); setHistoryError('');
    try {
      if (target.kind === 'one') {
        const result = await deleteConsoleFileHistory(sessionParam, target.entry.id);
        setHistoryNotice('已清理恢复点 ' + target.entry.path + '，移除 ' + fileSize(result.removed_bytes) + ' 的副本数据。');
      } else {
        const result = await clearConsoleFileHistory(sessionParam);
        setHistoryNotice('已清理 ' + result.deleted_count + ' 个恢复点，移除 ' + fileSize(result.removed_bytes) + ' 的副本数据。');
      }
      setHistoryCleanupTarget(null); historyPaged.reload();
    } catch (e) {
      // A clear-all may have made progress before a storage error. Always re-read the actual remainder.
      setHistoryCleanupTarget(null); setHistoryError(errorMessage(e)); historyPaged.reload();
    } finally { setHistoryCleaning(false); }
  }
  function changeMoveTo(value: string): void { setMoveTo(value); setMoveError(''); setMoveConflict(false); }
  function closeUpload(): void { if (uploading) return; setUploadOpen(false); setUploadFile(null); setUploadError(''); setUploadConflict(false); }
  function chooseUploadFile(next: File | null): void { setUploadFile(next); setUploadConflict(false); setUploadError(next && next.size > UPLOAD_MAX_BYTES ? '文件超过 32 MiB 的单文件上传上限，请选择更小的文件。' : ''); }
  function changeUploadDir(value: string): void { setUploadDir(value); setUploadError(''); setUploadConflict(false); }
  function confirmSwitch(): void {
    const pending = pendingSwitch; setPendingSwitch(null); if (!pending) return;
    if (pending.kind === 'new') { releaseFile(); if (file) setEditorValue(file.content); setNewPath(''); setNewContent(''); setNewError(''); setNewOpen(true); return; }
    if (pending.kind === 'upload') { releaseFile(); if (file) setEditorValue(file.content); beginUpload(); return; }
    if (pending.kind === 'move') { releaseFile(); if (file) { setEditorValue(file.content); beginMove(); } return; }
    if (pending.kind === 'history') { releaseFile(); if (file) setEditorValue(file.content); void restoreHistoryNow(pending.entry); return; }
    releaseFile();
    if (pending.kind === 'file') { setFile(null); setEditorValue(''); setSelectedPath(pending.path); return; }
    setSelectedPath(''); setFile(null); setEditorValue('');
    const next = new URLSearchParams(searchParams); next.set('session', pending.id); filesPaged.setPageSize(filesPaged.pageSize); setSearchParams(next);
  }
  async function uploadWorkspaceFile(overwrite: boolean): Promise<void> {
    if (!uploadFile || !sessionParam || uploading || archiving) return;
    if (uploadFile.size > UPLOAD_MAX_BYTES) { setUploadError('文件超过 32 MiB 的单文件上传上限，请选择更小的文件。'); return; }
    const name = uploadFile.name;
    if (!name || name === '.' || name === '..' || /[\\/\0]/.test(name)) { setUploadError('本地文件名无效，请重新选择文件。'); return; }
    const rawDirectory = uploadDir.trim().replace(/\\/g, '/');
    const directory = normalizeUploadDir(rawDirectory);
    if (rawDirectory.includes('\0') || directory.split('/').some(part => part === '.' || part === '..')) { setUploadError('上传目录不能包含 . 或 .. 路径段。'); return; }
    const target = (directory ? directory + '/' : '') + name;
    setUploading(true); setUploadError('');
    try {
      const result = await uploadConsoleFile(sessionParam, target, uploadFile, overwrite);
      releaseFile();
      setUploadOpen(false); setUploadFile(null); setUploadDir(''); setUploadConflict(false);
      setFilter(''); filesPaged.setPage(1); filesPaged.setPageSize(filesPaged.pageSize);
      setFileNotice((result.overwritten ? '已覆盖 ' : '已上传 ') + result.path + '（' + fileSize(result.size) + '）');
      setDownloadNotice(''); setEpoch(e => e + 1); setSelectedPath(result.path);
    } catch (e: any) {
      if (e?.code === 'file_exists') { setUploadConflict(true); setUploadError(''); }
      else { setUploadConflict(false); setUploadError(errorMessage(e)); }
    } finally { setUploading(false); }
  }
  async function moveWorkspaceFile(overwrite: boolean): Promise<void> {
    if (!sessionParam || !moveFrom || moving || archiving) return;
    const target = moveTo.trim();
    if (!target) { setMoveError('请输入新的文件路径。'); return; }
    if (target === moveFrom) { setMoveError('新路径与当前文件相同。'); return; }
    setMoving(true); setMoveError('');
    try {
      const result = await moveConsoleFile(sessionParam, moveFrom, target, overwrite);
      releaseFile();
      setMoveOpen(false); setMoveConflict(false); setMoveFrom(''); setMoveTo('');
      setFilter(''); filesPaged.setPage(1); filesPaged.setPageSize(filesPaged.pageSize);
      setFileNotice((result.overwritten ? '已替换并移动 ' : '已移动 ') + result.from + ' → ' + result.to + '（' + fileSize(result.size) + '）');
      setDownloadNotice(''); setEpoch(e => e + 1); setSelectedPath(result.to);
    } catch (e: any) {
      if (e?.code === 'file_exists') { setMoveConflict(true); setMoveError(''); }
      else { setMoveConflict(false); setMoveError(errorMessage(e)); }
    } finally { setMoving(false); }
  }
  async function reloadLatestFile(): Promise<void> {
    if (!sessionParam || !file || reloading || saving || deleting || archiving) return;
    const targetPath = file.path; setReloading(true); setFileError('');
    try {
      const latest = await consoleApi<FileRead>('/files/read?session_id=' + encodeURIComponent(sessionParam) + '&path=' + encodeURIComponent(targetPath));
      if (selectedPathRef.current !== targetPath) return;
      releaseFile(); setFile(latest); setEditorValue(latest.content || ''); setFileConflict(null); setDownloadNotice(''); setFileNotice(''); setEpoch(e => e + 1);
    } catch (e) { setFileError(errorMessage(e)); }
    finally { setReloading(false); }
  }
  function refreshNow(): void {
    if (!sessionParam) return;
    if (file) { releaseFile(); setEditorValue(file.content); }
    setFileConflict(null); setFileError(''); setDownloadNotice(''); setFileNotice(''); setEpoch(e => e + 1);
  }
  function requestRefresh(): void { if (!sessionParam || saving || creating || deleting || reloading || archiving) return; if (dirty) { setRefreshConfirmOpen(true); return; } refreshNow(); }
  async function saveFile(overwrite = false) {
    if (!file || !sessionParam || readOnly || saving || archiving) return;
    const targetPath = file.path; const content = editorValue; setSaving(true); setFileError('');
    try {
      let expectedRevision = file.revision;
      if (overwrite) {
        // The explicit overwrite still compares against a freshly read revision, so a newer change during confirmation is not overwritten silently.
        const latest = await consoleApi<FileRead>('/files/read?session_id=' + encodeURIComponent(sessionParam) + '&path=' + encodeURIComponent(targetPath));
        expectedRevision = latest.revision;
      }
      const result = await writeConsoleFile(sessionParam, targetPath, content, { expectedRevision });
      releaseFile(); setFile(prev => prev && prev.path === targetPath ? { ...prev, content, size: result.size, revision: result.revision } : prev);
      setFileConflict(null); setOverwriteConfirmOpen(false); setEpoch(e => e + 1);
    } catch (e: any) {
      if (e?.code === 'file_revision_conflict') { setFileConflict({ kind: 'save', message: errorMessage(e) }); setOverwriteConfirmOpen(false); }
      else { setFileError(errorMessage(e)); setOverwriteConfirmOpen(false); }
    } finally { setSaving(false); }
  }
  async function downloadFile() {
    if (!file || !sessionParam || downloading || saving || archiving) return;
    const targetPath = file.path; setDownloading(true); setFileError(''); setDownloadNotice(''); setFileNotice(''); setArchiveNotice(''); setArchiveError('');
    try { const result = await downloadConsoleFile('/files/download?session_id=' + encodeURIComponent(sessionParam) + '&path=' + encodeURIComponent(targetPath), targetPath.split('/').pop() || 'download'); setDownloadNotice('已下载 ' + result.filename + '（' + fileSize(result.bytes) + '）'); }
    catch (e) { setFileError(errorMessage(e)); }
    finally { setDownloading(false); }
  }
  async function archiveWorkspace() {
    if (!sessionParam || archiveBlocked) return;
    setArchiving(true); setArchiveNotice(''); setArchiveError(''); setDownloadNotice(''); setFileError(''); setFileNotice('');
    try {
      const stem = (currentSession?.title || 'workspace').trim().replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60).trim() || 'workspace';
      const result = await downloadConsoleFile('/files/archive?session_id=' + encodeURIComponent(sessionParam), stem + '.zip');
      const info = result.archive;
      setArchiveNotice('已下载 ' + result.filename + '（' + fileSize(result.bytes) + (info ? '，' + info.files + ' 个文件、' + info.directories + ' 个目录' : '') + '）');
    } catch (e) { setArchiveError(errorMessage(e)); }
    finally { setArchiving(false); }
  }
  function changeSearchMode(mode: 'path' | 'content') { if (searchMode === mode) return; setSearchMode(mode); setContentPage(1); setContentError(''); }
  function chooseContentHit(path: string) { if (archiving) return; if (dirty) { setPendingSwitch({ kind: 'file', path }); return; } setFileNotice(''); setSelectedPath(path); }

  async function createFile() {
    if (!sessionParam || creating || archiving) return;
    let path = newPath.trim().replace(/^\/+/, ''); if (!path) { setNewError('请输入文件路径，例如 notes/plan.md'); return; }
    if (path.includes('..')) { setNewError('路径不能包含 ..。'); return; }
    setCreating(true); setNewError('');
    try { const res = await writeConsoleFile(sessionParam, path, newContent, { createOnly: true }); releaseNew(); setNewOpen(false); setEpoch(e => e + 1); setSelectedPath(res.path || path); }
    catch (e: any) { setNewError(errorMessage(e)); }
    finally { setCreating(false); }
  }
  async function deleteFile() {
    if (!file || !sessionParam || deleting || archiving) return; const targetPath = file.path; const targetRevision = file.revision; setDeleting(true); setFileError('');
    try { await deleteConsoleFile(sessionParam, targetPath, targetRevision); releaseFile(); setDeleteOpen(false); setFileConflict(null); setSelectedPath(''); setFile(null); setEpoch(e => e + 1); }
    catch (e: any) {
      if (e?.code === 'file_revision_conflict') setFileConflict({ kind: 'delete', message: errorMessage(e) });
      else setFileError(errorMessage(e));
      setDeleteOpen(false);
    }
    finally { setDeleting(false); }
  }

  const brand = 'files-page';
  return (
    <div className={brand + ' page'}>
      <PageHeader eyebrow="WORKSPACE" title="文件" description="浏览器里的实际工作区。智能体在 /data 中生成、修改的文件会持久保存在本机，沙箱停止后仍可查看。" actions={<><button type="button" className="btn btn-ghost btn-md" disabled={saving || creating || deleting || moving || reloading || archiving} onClick={requestRefresh}><RefreshCw size={15} /> 刷新</button><Button variant="outline" disabled={!sessionParam || archiveBlocked} loading={archiving} onClick={() => void archiveWorkspace()} title="将已保存的工作区文件打包为 ZIP 下载；不含未保存的草稿、恢复点和忽略的目录"><Archive size={15} aria-hidden="true" /> 打包下载</Button><Button variant="outline" disabled={!sessionParam || saving || downloading || creating || deleting || moving || uploading || reloading || archiving || !!historyRestoringId || historyCleaning} onClick={openHistory} title="查看自动保留的修改前版本并创建恢复副本"><History size={15} aria-hidden="true" /> 恢复点</Button><Button variant="outline" disabled={!sessionParam || saving || !!fileConflict || reloading || archiving} onClick={openUpload}><Upload size={15} aria-hidden="true" /> 上传文件</Button><Button variant="primary" disabled={!sessionParam || archiving} onClick={openNewFile}><Plus size={16} /> 新建文件</Button></>} />

      {archiveNotice ? <div ref={archiveNoticeRef} tabIndex={-1} className="notice notice-success file-archive-notice" role="status"><CheckCircle2 size={15} aria-hidden="true" /><span>{archiveNotice}</span></div> : null}
      {archiveError ? <div ref={archiveErrorRef} tabIndex={-1} className="notice notice-error file-archive-notice" role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{archiveError}</span></div> : null}

      {sessionsLoaded && sessions.length === 0 ? <div className="card panel"><EmptyState icon={<FolderOpen size={28} />} title="还没有可浏览的工作区" description="每个会话有独立的工作区。先创建一个会话并让它开始工作，文件会出现在这里。" action={<Link to="/sessions?new=1" className="btn btn-primary btn-md">新建会话</Link>} /></div> : (
        <div className="file-layout" aria-busy={archiving}>
          <aside className={cx('file-side card', searchMode === 'content' && contentResult && 'file-side-search')} aria-label="工作区文件列表">
            <div className="file-side-head"><div className="eyebrow">工作区</div><Select label="选择会话工作区" disabled={archiving} menuMinWidth={480} value={sessionParam} onChange={chooseSession} options={sessions.map(s => ({ value: s.id, label: (s.title || "未命名会话") + " · " + s.id.slice(-6), description: (s.agent?.name || s._ui?.agent_name || "智能体") + " · " + s.status + " · " + s.id, text: s.title + " " + s.id + " " + (s.agent?.name || s._ui?.agent_name || "") }))} />{currentSession ? <div className="file-session-meta"><span className="status-dot offline" /> {currentSession.agent?.name || currentSession._ui?.agent_name || '智能体'} · {timeAgo(currentSession.updated_at)} 更新</div> : null}</div>
            <div className="file-toolbar">
              <div className="file-search-modes" role="group" aria-label="搜索范围">
                <button type="button" className={cx(searchMode === 'path' && 'active')} aria-pressed={searchMode === 'path'} onClick={() => changeSearchMode('path')}><FileText size={13} aria-hidden="true" /> 文件名</button>
                <button type="button" className={cx(searchMode === 'content' && 'active')} aria-pressed={searchMode === 'content'} onClick={() => changeSearchMode('content')}><Search size={13} aria-hidden="true" /> 文件内容</button>
              </div>
              {searchMode === 'path' ? <div className="search-box small"><FileText size={14} aria-hidden="true" /><input value={filter} onChange={e => { setFilter(e.target.value); filesPaged.setPage(1); }} placeholder="筛选路径…" aria-label="筛选文件路径" /></div> : <div className="search-box small"><Search size={14} aria-hidden="true" /><input value={contentQuery} onChange={e => { setContentQuery(e.target.value); setContentPage(1); setContentError(''); }} placeholder="搜索已保存的文件内容…" aria-label="搜索文件内容" autoComplete="off" spellCheck={false} /></div>}
            </div>
            {searchMode === 'path' ? <>
            {filesLoading ? <div className="file-list-loading"><span className="spinner" /> 正在读取…</div> : filingError && !filesPaged.response ? <div className="file-list-empty"><AlertCircle size={20} /><span>文件列表加载失败</span><small>{filingError}</small></div> : files.length === 0 ? <div className="file-list-empty"><Folder size={22} /><span>{filter.trim() ? '没有匹配的文件' : '工作区还是空的'}</span><small>{filter.trim() ? '换一个关键词看看。' : '让智能体写入文件，或点击右上角新建或上传。'}</small></div> : (
              <div className={cx('file-tree', filesPaged.loading && 'is-loading')} role="group" aria-label="工作区文件列表" aria-busy={filesPaged.loading || archiving} tabIndex={archiving ? 0 : undefined}>
                {files.map(f => {
                  const isDir = f.kind === 'directory' || f.path.endsWith('/');
                  const depth = (f.path.match(/\//g) || []).length;
                  return isDir ? <div key={f.path} className="file-tree-dir" style={{ paddingLeft: 12 + depth * 14 }}><Folder size={15} /><span>{f.name}</span></div> : <button key={f.path} type="button" disabled={archiving} className={cx('file-tree-item', selectedPath === f.path && 'active')} style={{ paddingLeft: 12 + depth * 14 }} onClick={() => chooseFile(f.path)}><FileText size={15} /><span>{f.name}</span><small>{f.ext ? f.ext.toUpperCase() : fileSize(f.size)}</small></button>;
                })}
              </div>
            )}
            </> : !contentQuery.trim() ? <div className="file-list-empty file-content-prompt"><Search size={22} /><span>搜索文件里写了什么</span><small>输入关键词，在当前工作区已保存的文本文件中做不区分大小写的字面搜索。不会搜索文件名，也不会发送给智能体。</small></div> : contentError && !contentLoading ? <div className="file-list-empty file-content-error" role="alert"><AlertCircle size={20} /><span>内容搜索暂时失败</span><small>{contentError}</small><Button variant="outline" size="sm" onClick={() => setContentReload(n => n + 1)}><RefreshCw size={13} aria-hidden="true" /> 重试</Button></div> : contentLoading && !contentResult ? <div className="file-list-loading"><span className="spinner" /> 正在扫描文件内容…</div> : contentResult && contentResult.total === 0 ? <div className="file-list-empty"><Search size={22} /><span>没有找到包含这段文字的文件</span><small>只匹配已保存的纯文本内容。换一个关键词，或切到「文件名」搜索路径。</small></div> : contentResult ? <>
              <div className="file-search-summary" role="status" aria-live="polite"><strong>找到 {contentResult.total} 个匹配文件</strong>{contentLoading ? <span className="file-search-updating"><span className="spinner" aria-hidden="true" /> 正在更新…</span> : null}</div>
              {contentResult.scan.truncated ? <div className="file-search-limit"><AlertCircle size={14} aria-hidden="true" /><span>为保持响应，本次最多检查 600 个文件、8 MiB 原始内容。结果可能不完整；可减少工作区中的大文件后再试。</span></div> : null}
              <ul className={cx('file-results-list', contentLoading && 'is-loading')} aria-label="内容匹配文件" aria-busy={contentLoading || archiving} tabIndex={archiving ? 0 : undefined}>
                {contentResult.data.map(hit => <li key={hit.path}>
                  <button type="button" disabled={archiving} className={cx('file-result', selectedPath === hit.path && 'active')} onClick={() => chooseContentHit(hit.path)} aria-label={'打开匹配文件：' + hit.path}>
                    <span className="file-result-head"><code className="file-result-path">{hit.path}</code><span className="file-result-count">{hit.match_count} 处{hit.match_count > hit.matches.length ? ' · 显示前 ' + hit.matches.length + ' 处' : ''}</span></span>
                    <span className="file-result-meta">{fileSize(hit.size)} · {hit.revision.slice(0, 19)}…</span>
                    <span className="file-result-contexts">{hit.matches.map(match => <span key={match.line} className="file-result-match"><span className="file-result-line">第 {match.line} 行</span><code>{match.text}</code></span>)}</span>
                  </button>
                </li>)}
              </ul>
              <div className="file-search-scan">已检查 {contentResult.scan.files_scanned} 个文件 / {fileSize(contentResult.scan.bytes_scanned)}{contentResult.scan.skipped_large ? ' · 跳过 ' + contentResult.scan.skipped_large + ' 个大于 1 MiB 的文件' : ''}{contentResult.scan.skipped_binary ? ' · 跳过 ' + contentResult.scan.skipped_binary + ' 个二进制或非 UTF-8 文件' : ''}{contentResult.scan.skipped_unreadable ? ' · ' + contentResult.scan.skipped_unreadable + ' 个文件不可读取' : ''}</div>
              <Pagination pagination={contentResult.pagination} onPageChange={setContentPage} onPageSizeChange={size => { setContentPageSize(size); setContentPage(1); }} label="内容搜索结果分页" pageSizeOptions={[5, 10, 20]} />
            </> : null}
            {searchMode === 'path' ? <Pagination pagination={filesPaged.pagination} onPageChange={filesPaged.setPage} onPageSizeChange={filesPaged.setPageSize} label="工作区文件分页" /> : null}
            <div className="file-side-foot"><HardDrive size={13} /> 文件保存在会话独立的工作区目录中</div>
          </aside>

          <section className="file-main card">
            {!sessionParam ? <div className="loading-block"><span className="spinner" /> 正在准备工作区…</div> : fileLoading ? <div className="loading-block"><span className="spinner" /> 正在打开文件…</div> : !selectedPath ? <EmptyState icon={<FolderOpen size={28} />} title={totalFiles ? '请选择一个文件' : '这个工作区是空的'} description={totalFiles ? '选择文件查看内容，或编辑后保存。' : '让智能体开始写文件，或点击「新建文件」直接创建一个。'} action={totalFiles ? undefined : <Button variant="primary" size="sm" disabled={archiving} onClick={openNewFile}><Plus size={14} /> 新建文件</Button>} /> : fileError && !file ? <div className="notice notice-error"><AlertCircle size={16} /><span>{fileError}</span></div> : file ? <>
              <div className="file-main-head">
                <div className="file-path"><span className="file-path-root">/data</span><ChevronRight size={14} /><span>{file.path}</span></div>
                <div className="file-head-actions">{dirty ? <Pill tone="amber">未保存</Pill> : <Pill tone="slate">已保存</Pill>}<Button variant="outline" size="sm" disabled={downloading || saving || archiving} loading={downloading} title={dirty ? '下载已保存版本，不包含未保存的修改' : file.binary ? '下载原始二进制文件' : '下载已保存的完整原始文件'} onClick={() => void downloadFile()}><Download size={14} aria-hidden="true" /> 下载</Button><Button variant="secondary" size="sm" disabled={!dirty || saving || readOnly || !!fileConflict || reloading || archiving} loading={saving} title={fileConflict ? '请先处理版本冲突' : '保存到工作区'} onClick={() => void saveFile()}><Save size={14} /> 保存</Button><Button variant="outline" size="sm" disabled={saving || downloading || moving || !!fileConflict || reloading || archiving} onClick={openMove} title="重命名或移动这个文件" aria-label="重命名或移动文件"><Pencil size={14} aria-hidden="true" /> 移动</Button><button type="button" className="icon-btn danger" aria-label="删除文件" disabled={saving || downloading || moving || deleting || !!fileConflict || reloading || archiving} onClick={() => setDeleteOpen(true)}><Trash2 size={15} /></button></div>
              </div>
              <div className="file-info-bar"><span><FileText size={14} /> {file.binary ? '二进制文件' : '文本文件'}</span><span>{fileSize(file.size)}</span>{file.truncated ? <span className="file-warn">仅显示前 128 KiB，下载可获取完整已保存文件</span> : null}{file.binary ? <span className="file-warn">不支持在线编辑，可下载原始文件</span> : null}</div>
              {fileNotice ? <div className="notice notice-success file-transfer-notice" role="status"><CheckCircle2 size={15} aria-hidden="true" /><span>{fileNotice}</span></div> : null}
              {downloadNotice ? <div className="notice notice-success file-transfer-notice" role="status"><CheckCircle2 size={15} aria-hidden="true" /><span>{downloadNotice}</span></div> : null}
              {fileConflict ? <div ref={conflictRef} tabIndex={-1} className="workspace-upload-conflict file-conflict" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <div>
                  <strong id="file-conflict-title">{fileConflict.kind === 'save' ? '文件在磁盘上已变化，本次保存未写入' : '文件在磁盘上已变化，本次删除未执行'}</strong>
                  <p>{fileConflict.message}</p>
                  <p className="file-conflict-help">{fileConflict.kind === 'save' ? '本地草稿仍保留在编辑器中。可以先载入最新内容查看变化；直接覆盖会用当前草稿替换整个磁盘文件，且无法恢复。' : '磁盘上的新内容没有受到影响。载入最新内容后可以重新查看或删除；如果编辑器里还有未保存的草稿，载入前会先征得你的确认。'}</p>
                  <div className="file-conflict-actions">
                    <Button variant="secondary" size="sm" loading={reloading} disabled={saving || deleting} onClick={() => { if (dirty) setReloadConfirmOpen(true); else void reloadLatestFile(); }}>载入最新内容</Button>
                    {fileConflict.kind === 'save' ? <Button variant="danger" size="sm" disabled={reloading || saving} onClick={() => setOverwriteConfirmOpen(true)}>覆盖并保存</Button> : null}
                  </div>
                </div>
              </div> : null}
              {file.binary ? <div className="file-binary"><FileText size={36} aria-hidden="true" /><h2>二进制文件不支持在线预览</h2><p>点击上方「下载」保存原始内容；如需分析或修改，请打开终端在沙箱中处理。</p><code>{file.path}</code></div> : <textarea className="file-editor" spellCheck={false} value={editorValue} readOnly={readOnly || saving || archiving} onChange={e => setEditorValue(e.target.value)} aria-label="文件内容编辑器" />}
              {fileError ? <div className="form-error file-error"><AlertCircle size={15} /> {fileError}</div> : null}
              <div className="file-main-foot"><span>{dirty ? '有修改尚未保存' : readOnly ? '只读预览' : '在文本编辑器中直接修改；保存后智能体下一次调用 Read 会看到新内容。'}</span><span>{num(editorValue.length)} 字符</span></div>
            </> : <div className="loading-block"><span className="spinner" /> 正在打开文件…</div>}
          </section>
        </div>
      )}

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="新建文件" subtitle={'将在 ' + (currentSession?.title || '当前会话') + ' 的 /data 下创建。'} closeGuard={newDirty ? { title: '放弃新建文件的内容？', description: '填写的文件路径或初始内容还没有保存。关闭后不会在当前工作区创建这个文件。', confirmLabel: '放弃新文件并关闭' } : undefined} footer={requestClose => <><Button variant="ghost" onClick={() => requestClose()}>取消</Button><Button variant="primary" loading={creating} onClick={() => void createFile()}>创建文件</Button></>}>
        <div className="form-grid"><Field label="文件路径" required hint="相对 /data。可以包含子目录，例如 notes/todo.md。"><input className="input mono-input" value={newPath} onChange={e => { setNewPath(e.target.value); setNewError(''); }} placeholder="notes/plan.md" autoFocus /></Field><Field label="初始内容"><textarea className="textarea file-new-content" rows={6} value={newContent} onChange={e => { setNewContent(e.target.value); setNewError(''); }} placeholder="可以留空，之后再编辑。" spellCheck={false} /></Field>{newError ? <div className="form-error" role="alert"><AlertCircle size={15} aria-hidden="true" /> {newError}</div> : null}</div>
      </Modal>
      <Modal open={uploadOpen} onClose={closeUpload} title="上传文件" subtitle={'保存到 ' + (currentSession?.title || '当前会话') + ' 的独立工作区。'} closeGuard={uploading ? { title: '上传进行中', description: '原始字节正在写入工作区，请等待这次上传完成。', confirmLabel: '继续等待' } : uploadFile ? { title: '放弃上传这个文件？', description: <>已选择的 <b>{uploadFile.name}</b> 还没有上传到工作区。关闭后会清空此次选择。</>, confirmLabel: '放弃上传并关闭' } : undefined} footer={requestClose => <><Button variant="ghost" disabled={uploading} onClick={() => requestClose()}>取消</Button><Button variant={uploadConflict ? 'danger' : 'primary'} loading={uploading} disabled={!uploadFile} onClick={() => void uploadWorkspaceFile(uploadConflict)}>{uploadConflict ? '确认覆盖并上传' : '上传到工作区'}</Button></>}>
        <div className="workspace-upload-form">
          <div className="field">
            <div className="field-label" id="workspace-upload-file-label">本地文件<span className="req">*</span></div>
            <label className={cx('workspace-upload-picker', uploadFile && 'has-file', uploading && 'is-uploading')}>
              <input id="workspace-upload-file" className="sr-only" type="file" disabled={uploading} aria-labelledby="workspace-upload-file-label" onChange={e => chooseUploadFile(e.target.files?.[0] || null)} />
              <span className="workspace-upload-icon" aria-hidden="true"><Upload size={20} /></span>
              <span className="workspace-upload-picker-copy"><strong>{uploadFile ? uploadFile.name : '选择本地文件'}</strong><small>{uploading ? '正在上传原始字节…' : uploadFile ? fileSize(uploadFile.size) + ' · 点击可更换文件' : '点击浏览，最大 32 MiB'}</small></span>
              <span className="workspace-upload-browse" aria-hidden="true">{uploadFile ? '更换' : '浏览'}</span>
            </label>
          </div>
          <Field label="上传到目录" hint="相对于 /data；留空表示工作区根目录。不存在的子目录会自动创建。">
            <input className="input mono-input" value={uploadDir} onChange={e => changeUploadDir(e.target.value)} placeholder="例如 reports/2026（留空为根目录）" disabled={uploading} spellCheck={false} />
          </Field>
          {uploadFile ? <div className="workspace-upload-target"><span>目标位置</span><code>/data/{uploadPreview}</code></div> : null}
          {uploadConflict ? <div className="workspace-upload-conflict" role="alert"><AlertCircle size={17} aria-hidden="true" /><div><strong>这个位置已有同名文件</strong><p><code>{uploadPreview}</code> 已存在。上传会以当前所选文件的字节完整替换它；覆盖后无法撤销。也可以更改目录、更换文件，或取消。</p></div></div> : null}
          {uploadError ? <div className="form-error" role="alert"><AlertCircle size={15} aria-hidden="true" /> {uploadError}</div> : null}
          <p className="workspace-upload-note">上传只把原始字节写入此工作区，不会执行文件，也不会自动发送给智能体。单个文件最大 32 MiB；更大的文件请使用终端。</p>
        </div>
      </Modal>
      <Modal open={moveOpen} onClose={closeMove} title="重命名或移动文件" subtitle={'在 ' + (currentSession?.title || '当前会话') + ' 的工作区内选择新位置。'} closeGuard={moving ? { title: '移动进行中', description: '文件正在迁移到新路径，请等待这次操作完成。', confirmLabel: '继续等待' } : moveTo.trim() !== moveFrom ? { title: '放弃这个新路径？', description: '新路径还没有保存。关闭后会清空输入，原文件不会移动。', confirmLabel: '放弃并关闭' } : undefined} footer={requestClose => <><Button variant="ghost" disabled={moving} onClick={() => requestClose()}>取消</Button><Button variant={moveConflict ? 'danger' : 'primary'} loading={moving} disabled={!moveTo.trim() || moveTo.trim() === moveFrom} onClick={() => void moveWorkspaceFile(moveConflict)}>{moveConflict ? '确认替换并移动' : '移动文件'}</Button></>}>
        <div className="workspace-upload-form workspace-move-form">
          <Field label="当前文件"><div className="workspace-upload-target"><span>当前路径</span><code>/data/{moveFrom}</code></div></Field>
          <Field label="新路径" required hint="输入完整的新路径，也可只修改文件名。相对于 /data；不存在的子目录会自动创建。">
            <input className="input mono-input" value={moveTo} onChange={e => changeMoveTo(e.target.value)} disabled={moving} placeholder="例如 notes/plan.md" spellCheck={false} autoComplete="off" autoCapitalize="none" autoFocus />
          </Field>
          {moveConflict ? <div className="workspace-upload-conflict" role="alert"><AlertCircle size={17} aria-hidden="true" /><div><strong>新位置已有同名文件</strong><p><code>{moveTo.trim()}</code> 已存在。继续会以当前文件的原始内容完整替换它；当前文件将使用新路径，目标位置原有的内容无法恢复。也可以修改新路径或取消。</p></div></div> : null}
          {moveError ? <div className="form-error" role="alert"><AlertCircle size={15} aria-hidden="true" /> {moveError}</div> : null}
          <p className="workspace-upload-note">移动只改变文件在工作区内的路径，不会修改内容。活跃终端正在使用工作区时不能移动；操作完成后，旧路径不再指向这个文件。</p>
        </div>
      </Modal>
      <Modal open={historyOpen} onClose={closeHistory} size="lg" title="文件恢复点" subtitle={'浏览 ' + (currentSession?.title || '当前会话') + ' 自动保留的修改前版本。'} closeGuard={historyRestoringId ? { title: '正在创建恢复副本', description: '服务端正在校验快照并写入新文件，请等待这次恢复完成。', confirmLabel: '继续等待' } : historyCleaning ? { title: '正在清理恢复点', description: '正在永久删除所选恢复点及其存储副本，请等待这次清理完成。', confirmLabel: '继续等待' } : historyDownloadingId ? { title: '正在下载旧版本', description: '浏览器正在接收这份恢复点的原始字节，请等待下载完成后再关闭。', confirmLabel: '继续等待' } : undefined} footer={requestClose => <Button variant="ghost" disabled={!!historyRestoringId || historyCleaning || !!historyDownloadingId} onClick={() => requestClose()}>关闭</Button>}>
        <div className="file-history">
          <p className="file-history-intro">在保存、覆盖上传、覆盖移动、删除已有文件或智能体写回前，系统会先保留被替换或删除的旧内容；如果恢复点暂时无法写入，原文件不会被改动。未保存的草稿不包含在内，这里也不是完整备份。</p>
          {historyNotice ? <div ref={historyNoticeRef} className="notice notice-success file-history-notice" role="status" tabIndex={-1}><CheckCircle2 size={15} aria-hidden="true" /><span>{historyNotice}</span></div> : null}
          {historyAlert ? <div ref={historyErrorRef} className="form-error file-history-error" role="alert" tabIndex={-1}><AlertCircle size={15} aria-hidden="true" /> <span>{historyAlert}</span></div> : null}
          {historyLoading ? <div className="file-history-loading-block"><span className="spinner" aria-hidden="true" /> 正在读取恢复点…</div> : !historyPaged.response && historyPaged.error ? null : <>
            <div className="file-history-summary">
              <div className="file-history-summary-state"><span>共 <strong>{historyPaged.pagination?.total ?? 0}</strong> 个恢复点</span>{historyPaged.loading ? <span className="file-history-refreshing" role="status"><span className="spinner" aria-hidden="true" /> 正在更新…</span> : null}</div>
              {(historyPaged.pagination?.total ?? 0) > 0 ? <Button variant="ghost" size="sm" className="file-history-clear" disabled={historyPaged.loading || !!historyRestoringId || historyCleaning || !!historyDownloadingId} onClick={requestClearHistory} aria-label="清除全部恢复点" title="永久删除当前会话的全部恢复点"><Trash2 size={14} aria-hidden="true" /> 清除全部</Button> : null}
            </div>
            {historyEntries.length === 0 ? <div className="file-history-empty"><span className="file-history-empty-icon" aria-hidden="true"><History size={24} /></span><strong>还没有可恢复的历史版本</strong><p>替换或删除已有文件时，系统会先保留一份修改前副本。之后可以在这里把某个旧版本恢复为一份新文件。</p></div> : <>
              <ul className={cx('file-history-list', historyPaged.loading && 'is-loading')} aria-busy={historyPaged.loading}>
                {historyEntries.map(entry => { const meta = HISTORY_REASON_META[entry.reason] || { label: entry.reason, tone: 'slate' as const }; return (
                  <li key={entry.id} className="file-history-item">
                    <div className="file-history-copy">
                      <div className="file-history-top"><Pill tone={meta.tone}>{meta.label}</Pill><time dateTime={entry.created_at} title={new Date(entry.created_at).toLocaleString('zh-CN')}>{timeAgo(entry.created_at)}</time></div>
                      <code className="file-history-path">{entry.path}</code>
                      <div className="file-history-meta"><span>{fileSize(entry.size)}</span><span aria-hidden="true">·</span><span title={entry.sha256}>sha256 {entry.sha256.slice(0, 12)}…</span></div>
                    </div>
                    <div className="file-history-actions">
                      <Button variant="outline" size="sm" disabled={!!historyRestoringId || historyCleaning || !!historyDownloadingId || !!historyCleanupTarget || historyPaged.loading} onClick={() => openHistoryPreview(entry)} title="只读查看这个历史版本，不会修改或恢复工作区" aria-label={'预览恢复点：' + entry.path}><Eye size={14} aria-hidden="true" /> 预览</Button>
                      <Button variant="ghost" size="sm" loading={historyDownloadingId === entry.id} disabled={!!historyDownloadingId || !!historyRestoringId || historyCleaning || !!historyCleanupTarget || historyPaged.loading} onClick={() => void downloadHistory(entry, 'list')} title="下载这个历史版本的完整原始字节，不修改工作区" aria-label={'下载恢复点：' + entry.path}><Download size={14} aria-hidden="true" /> 下载</Button>
                      <Button variant="outline" size="sm" loading={historyRestoringId === entry.id} disabled={!!historyRestoringId || historyCleaning || !!historyDownloadingId || !!historyCleanupTarget || historyPaged.loading} onClick={() => requestRestoreHistory(entry)} title="创建一份新副本，不会覆盖现有文件" aria-label={'从恢复点创建副本：' + entry.path}><RotateCcw size={14} aria-hidden="true" /> 恢复副本</Button>
                      <Button variant="ghost" size="sm" className="file-history-delete" disabled={!!historyRestoringId || historyCleaning || !!historyDownloadingId || !!historyCleanupTarget || historyPaged.loading} onClick={() => requestDeleteHistory(entry)} title="永久删除这个恢复点，不会影响工作区文件" aria-label={'删除恢复点：' + entry.path}><Trash2 size={14} aria-hidden="true" /> 删除</Button>
                    </div>
                  </li>
                ); })}
              </ul>
              <Pagination pagination={historyPaged.pagination} onPageChange={historyPaged.setPage} onPageSizeChange={historyPaged.setPageSize} label="恢复点分页" pageSizeOptions={[5, 10, 20]} />
            </>}
          </>}
          <p className="file-history-note">恢复只会创建一份新文件，不会覆盖或删除现有内容。副本优先放在原内容所在目录；该目录不可用时放入工作区的 recovered/。{historyRetention ? <> 每个会话最多保留 <strong>{historyRetention.max_entries}</strong> 个恢复点，合计不超过 <strong>{capacitySize(historyRetention.max_bytes)}</strong>；修改前大于 <strong>{capacitySize(historyRetention.max_file_bytes)}</strong> 的文件不保留。达到上限时会先清理较旧记录。</> : null}</p>
        </div>
      </Modal>
      <Modal open={!!historyPreviewEntry} onClose={closeHistoryPreview} size="xl" title="恢复点预览" subtitle="只读查看自动保留的历史版本，不会修改或恢复当前工作区。" closeGuard={historyDownloadingId ? { title: '正在下载旧版本', description: '浏览器正在接收这份恢复点的原始字节，请等待下载完成后再关闭。', confirmLabel: '继续等待' } : undefined} footer={requestClose => <>
        <Button variant="ghost" disabled={!!historyDownloadingId} onClick={() => requestClose()}>关闭</Button>
        <Button variant="primary" loading={!!historyPreviewEntry && historyDownloadingId === historyPreviewEntry.id} disabled={!historyPreviewData || historyPreviewLoading || (!!historyDownloadingId && historyDownloadingId !== historyPreviewEntry?.id)} onClick={() => { if (historyPreviewEntry) void downloadHistory(historyPreviewEntry, 'preview'); }} title="下载这个历史版本的完整原始字节，不修改工作区" aria-label={historyPreviewEntry ? '下载旧版本：' + historyPreviewEntry.path : '下载旧版本'}><Download size={15} aria-hidden="true" /> 下载旧版本</Button>
      </>}>
        <div className="file-history-preview" aria-busy={historyPreviewLoading}>
          {historyPreviewNotice ? <div ref={historyPreviewNoticeRef} className="notice notice-success file-history-preview-message" role="status" tabIndex={-1}><CheckCircle2 size={15} aria-hidden="true" /><span>{historyPreviewNotice}</span></div> : null}
          {historyPreviewError ? <div ref={historyPreviewErrorRef} className="form-error file-history-preview-message" role="alert" tabIndex={-1}><AlertCircle size={15} aria-hidden="true" /><span>{historyPreviewError}</span>{historyPreviewEntry && !historyPreviewLoading && !historyPreviewData ? <Button variant="outline" size="sm" onClick={() => openHistoryPreview(historyPreviewEntry)}>重试读取</Button> : null}</div> : null}
          {historyPreviewLoading ? <div className="file-history-loading-block" role="status"><span className="spinner" aria-hidden="true" /> 正在校验并读取历史版本…</div> : historyPreviewData && historyPreviewMeta ? <>
            <div className="file-history-preview-head">
              <div className="file-history-preview-path"><span>历史版本路径</span><code>{historyPreviewData.path}</code></div>
              <div className="file-history-preview-meta"><Pill tone={historyPreviewMeta.tone}>{historyPreviewMeta.label}</Pill><time dateTime={historyPreviewData.created_at}>{new Date(historyPreviewData.created_at).toLocaleString('zh-CN', { hour12: false })}</time><span aria-hidden="true">·</span><span>{fileSize(historyPreviewData.size)}</span></div>
              <div className="file-history-preview-sha"><span>SHA-256</span><code title={historyPreviewData.sha256}>{historyPreviewData.sha256}</code></div>
            </div>
            {historyPreviewData.binary ? <div className="file-history-preview-binary"><span className="file-history-preview-binary-icon" aria-hidden="true"><FileText size={26} /></span><div><h3>这是一个二进制历史版本</h3><p>快照包含二进制字节，因此不显示为文本，避免把控制字符或乱码当成文件内容。可以下载完整旧版本（{fileSize(historyPreviewData.size)}）。需要重新使用时，请关闭预览并选择“恢复副本”。</p></div></div> : historyPreviewData.size === 0 ? <div className="file-history-preview-binary"><span className="file-history-preview-binary-icon" aria-hidden="true"><FileText size={26} /></span><div><h3>这个历史版本是空文件</h3><p>快照包含 0 字节。下载得到的也是空文件；需要重新使用时，请关闭预览并选择“恢复副本”。</p></div></div> : <>
              <div className="file-history-preview-frame">
                <div className="file-history-preview-caption"><span>{historyPreviewData.truncated ? '仅显示前 128 KiB' : '完整只读预览'}</span><span>只读 · 不会写回工作区</span></div>
                <pre role="region" tabIndex={0} aria-label={'历史版本只读内容：' + historyPreviewData.path} className="file-history-preview-code">{historyPreviewData.content}</pre>
              </div>
              {historyPreviewData.truncated ? <p className="file-history-preview-note"><AlertCircle size={15} aria-hidden="true" /><span>文件共 {fileSize(historyPreviewData.size)}，预览仅显示前 128 KiB。要查看完整内容，请下载旧版本；下载不受这个预览上限限制。</span></p> : null}
              <p className="file-history-preview-footnote">预览只读取这份已校验的快照。需要重新使用旧内容时，请关闭预览并选择“恢复副本”；系统会创建一份新文件，不会覆盖现有文件。</p>
            </>}
          </> : null}
        </div>
      </Modal>
      <ConfirmModal open={!!historyCleanupTarget} onClose={cancelHistoryCleanup} onConfirm={() => void confirmHistoryCleanup()} title={historyCleanupTarget?.kind === 'all' ? '清除全部恢复点？' : '删除这个恢复点？'} description={historyCleanupTarget?.kind === 'one' ? <span>将永久删除恢复点 <b>{historyCleanupTarget.entry.path}</b>（{fileSize(historyCleanupTarget.entry.size)}，{timeAgo(historyCleanupTarget.entry.created_at)}）的旧内容快照。删除后无法再从此恢复点创建副本，也不会影响工作区里的当前文件或已经恢复的副本。</span> : <span>将永久删除当前会话的全部 <b>{historyCleanupTarget?.count ?? 0}</b> 个恢复点，之后无法再恢复它们。工作区里的当前文件、未保存的草稿与已经恢复的副本不受影响。</span>} confirmLabel={historyCleanupTarget?.kind === 'all' ? '清除全部恢复点' : '永久删除恢复点'} danger loading={historyCleaning} />
      <ConfirmModal open={reloadConfirmOpen} onClose={() => setReloadConfirmOpen(false)} onConfirm={() => { setReloadConfirmOpen(false); void reloadLatestFile(); }} title="载入最新内容并丢弃本地草稿？" description={<span>将重新读取 <b>{file?.path}</b> 的最新内容并替换编辑器里尚未保存的草稿。这些本地修改会丢失，且无法恢复。</span>} confirmLabel="放弃草稿并载入" danger />
      <ConfirmModal open={overwriteConfirmOpen} onClose={() => { if (!saving) setOverwriteConfirmOpen(false); }} onConfirm={() => void saveFile(true)} title="覆盖磁盘上的最新内容？" description={<span>会用编辑器里的当前草稿完整替换 <b>{file?.path}</b> 的最新版本。其他操作在这段时间写入的内容将被覆盖，且无法恢复。</span>} confirmLabel="覆盖并保存" danger loading={saving} />
      <ConfirmModal open={refreshConfirmOpen} onClose={() => setRefreshConfirmOpen(false)} onConfirm={() => { setRefreshConfirmOpen(false); refreshNow(); }} title="放弃修改并刷新工作区？" description="刷新会载入磁盘上的最新内容，当前编辑器中尚未保存的修改会丢失，且无法恢复。" confirmLabel="放弃修改并刷新" danger />
      <ConfirmModal open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={() => void deleteFile()} title="删除这个文件？" description={<span>将永久删除 <b>{file?.path}</b>。这个操作不能撤销。</span>} confirmLabel="删除文件" danger loading={deleting} />
      <ConfirmModal open={!!pendingSwitch} onClose={() => setPendingSwitch(null)} onConfirm={confirmSwitch} title="放弃未保存的修改？" description={<span>{pendingSwitch?.kind === 'file' ? <>文件 <b>{file?.path}</b> 的修改尚未保存。切换文件会丢失这些修改，且无法恢复。</> : pendingSwitch?.kind === 'new' ? <>当前文件 <b>{file?.path}</b> 的修改尚未保存。打开新建文件窗口会还原未保存的编辑。新的文件创建后会切换到新文件。</> : pendingSwitch?.kind === 'upload' ? <>当前文件 <b>{file?.path}</b> 的修改尚未保存。确认后会还原这些未保存的编辑并打开上传窗口；上传只使用随后选择的本地文件，不包含编辑器里的内容。</> : pendingSwitch?.kind === 'move' ? <>当前文件 <b>{file?.path}</b> 的修改尚未保存。确认后会还原这些未保存的编辑并打开移动窗口；移动只改变已保存文件的路径，不包含编辑器里的内容。</> : pendingSwitch?.kind === 'history' ? <>当前文件 <b>{file?.path}</b> 的修改尚未保存。确认后会放弃这些未保存的编辑，并从恢复点 <b>{pendingSwitch.entry.path}</b> 创建一份新副本。原文件和其他已有文件不会被覆盖；创建后编辑器会切换到这份副本。</> : <>当前文件 <b>{file?.path}</b> 的修改尚未保存。切换工作区会丢失这些修改，且无法恢复。</>}</span>} confirmLabel={pendingSwitch?.kind === 'new' ? '放弃修改并新建' : pendingSwitch?.kind === 'upload' ? '放弃修改并上传' : pendingSwitch?.kind === 'move' ? '放弃修改并移动' : pendingSwitch?.kind === 'history' ? '放弃修改并恢复副本' : '放弃修改并切换'} danger />
    </div>
  );
}
