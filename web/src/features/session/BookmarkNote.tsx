import { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Check, PencilLine, X } from 'lucide-react';
import { consoleApi, errorMessage } from '../../api';
import { Button } from '../../components';
import { BOOKMARK_NOTE_MAX_CHARS, bookmarkNoteLength, bookmarkNoteTooLong } from './bookmarkNoteRules';

type Props = { bookmarkId: string; note: string; contextLabel: string; onSaved: (note: string, noteUpdatedAt: string | null) => void };

/** Inline editor for optional, workspace-shared notes beside a saved answer. Saving only PATCHes bookmark metadata. */
export default function BookmarkNote({ bookmarkId, note, contextLabel, onSaved }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const editRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pendingFocusRef = useRef<'edit' | 'input' | null>(null);
  const baseId = useId();
  const fieldId = 'bookmark-note-' + baseId;
  useEffect(() => { if (!editing) setDraft(note); }, [note, editing]);
  useEffect(() => {
    const target = pendingFocusRef.current; if (!target) return;
    pendingFocusRef.current = null;
    if (target === 'edit') { editRef.current?.focus({ preventScroll: true }); return; }
    const el = inputRef.current; if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  function startEditing() {
    setError(''); setSavedMessage(''); setDraft(note); pendingFocusRef.current = 'input'; setEditing(true);
  }
  function cancelEditing() {
    if (saving) return; setError(''); setSavedMessage(''); setDraft(note); pendingFocusRef.current = 'edit'; setEditing(false);
  }
  async function saveNote() {
    if (saving) return;
    if (bookmarkNoteTooLong(draft)) {
      setError('备注最多容纳 ' + BOOKMARK_NOTE_MAX_CHARS + ' 个字符；请缩短后再保存，原回答和收藏没有变化。');
      return;
    }
    setSaving(true); setError(''); setSavedMessage('');
    try {
      const result = await consoleApi<{ note: string; note_updated_at: string | null }>(
        '/answer-bookmarks/' + encodeURIComponent(bookmarkId), { method: 'PATCH', body: { note: draft } },
      );
      onSaved(result.note, result.note_updated_at); pendingFocusRef.current = 'edit'; setEditing(false);
      setSavedMessage(result.note ? '备注已保存，工作区里的成员都会看到。' : '备注已清空。');
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  }
  const tooLong = bookmarkNoteTooLong(draft);
  return (
    <section className="bookmark-note" aria-label={'收藏备注：' + contextLabel + '（条目 ' + bookmarkId + '）'}>
      {editing ? (
        <div className="bookmark-note-editor">
          <label htmlFor={fieldId} className="bookmark-note-label">收藏备注</label>
          <textarea ref={inputRef} id={fieldId} className="bookmark-note-input" rows={3} value={draft} disabled={saving} onChange={event => { setDraft(event.target.value); if (error) setError(''); }} aria-describedby={fieldId + '-hint ' + fieldId + '-count' + (error ? ' ' + fieldId + '-error' : '')} placeholder="记下这篇回答为什么值得回看，或下次追问的线索…" />
          <div className="bookmark-note-meta">
            <span id={fieldId + '-hint'}>仅保存在当前工作区的收藏里，成员都可查看和编辑；不会改动原回答或触发模型调用。</span>
            <span id={fieldId + '-count'} className={tooLong ? 'bookmark-note-count is-over' : 'bookmark-note-count'}>{bookmarkNoteLength(draft)} / {BOOKMARK_NOTE_MAX_CHARS} 字符</span>
          </div>
          {error ? <div id={fieldId + '-error'} className="bookmark-note-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div> : null}
          <div className="bookmark-note-actions">
            <Button variant="secondary" size="sm" disabled={saving} onClick={cancelEditing}><X size={14} aria-hidden="true" /> 取消</Button>
            <Button variant="primary" size="sm" loading={saving} onClick={() => void saveNote()}><Check size={14} aria-hidden="true" /> 保存备注</Button>
          </div>
        </div>
      ) : (
        <div className="bookmark-note-read">
          <div className="bookmark-note-copy">
            <span className="bookmark-note-kicker">收藏备注</span>
            {note ? <p className="bookmark-note-text">{note}</p> : <p className="bookmark-note-empty">还没有备注。可以记下这篇回答为什么值得回看，或下次追问的线索。</p>}
            {note ? <span className="bookmark-note-shared">工作区共享，可随时修改；回答原文保持不变。</span> : null}
          </div>
          <button ref={editRef} type="button" className="bookmark-note-edit" aria-label={note ? '编辑收藏备注' : '为这条收藏写备注'} onClick={startEditing}><PencilLine size={14} aria-hidden="true" /> {note ? '编辑备注' : '写备注'}</button>
        </div>
      )}
      <div className="bookmark-note-feedback" role="status" aria-live="polite">{savedMessage}</div>
    </section>
  );
}
