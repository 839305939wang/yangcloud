import { useEffect, useId, useState } from 'react';
import { AlertCircle, Database, Info } from 'lucide-react';
import type { Session } from '../../types';
import { useApp } from '../../store';
import { useUnsavedChanges } from '../../unsaved';
import { Button, Modal, Select } from '../../components';

type Props = { open: boolean; session: Session; saving: boolean; error: string; onClearError: () => void; onClose: () => void; onSave: (value: string | null) => Promise<boolean> };

export default function SessionMemoryDialog({ open, session, saving, error, onClearError, onClose, onSave }: Props) {
  const { boot } = useApp();
  const stores = boot?.memory_stores || [];
  const formId = useId();
  const initial = session.memory_store_id || '';
  const [draft, setDraft] = useState(initial);
  const [pending, setPending] = useState(false);
  useEffect(() => { if (open) setDraft(session.memory_store_id || ''); }, [open, session.id, session.memory_store_id]);
  const dirty = draft !== initial;
  const busy = saving || pending;
  const guardDescription = '本会话记忆库设置尚未保存。关闭后，这次选择不会生效。';
  useUnsavedChanges(open && dirty && !busy, { description: guardDescription });
  const options = [
    { value: '', label: '不使用记忆库', description: '不再向本会话注入长期记忆，也不提供 MemoryWrite。', text: '不使用记忆库' },
    ...stores.map(store => ({ value: store.id, label: store.name + ' · ' + (store.entries_count || 0) + ' 条记忆', description: store.description || '长期偏好与事实', text: store.name + ' ' + store.description + ' ' + (store.entries_count || 0) })),
  ];
  const initialStore = stores.find(store => store.id === initial);
  const save = async () => {
    if (busy || !dirty) return;
    setPending(true);
    const ok = await onSave(draft ? draft : null);
    setPending(false);
    if (ok) onClose();
  };
  const requestClose = () => { if (!busy) onClose(); };

  return <Modal open={open} onClose={requestClose} title='调整本会话记忆库' subtitle='为这个会话之后的模型回合选择长期记忆库；不改写智能体，也不影响其他会话。' size='sm' className='session-memory-dialog'
    closeGuard={dirty && !busy ? { description: guardDescription, confirmLabel: '放弃修改并关闭' } : undefined}
    footer={(modalRequestClose) => <><Button type='button' variant='secondary' disabled={busy} onClick={modalRequestClose}>取消</Button><Button type='submit' form={formId} variant='primary' loading={pending || saving} disabled={busy || !dirty}>保存记忆库</Button></>}>
    <form id={formId} className='session-memory-form' aria-busy={busy} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className='session-memory-current'><span>当前绑定</span><b>{session.memory_store_id ? (initialStore?.name || '未知记忆库') : '不使用记忆库'}</b><small>{session.memory_store_id ? (initialStore ? (initialStore.entries_count || 0) + ' 条记忆' : '当前工作区的记忆库列表中没有这个条目') : '不注入长期记忆，不提供 MemoryWrite。'}</small></div>
      <label className='session-memory-field'><span>这个会话使用的记忆库</span>
        <Select label='这个会话使用的记忆库' value={draft} onChange={value => { setDraft(value); if (error) onClearError(); }} options={options} disabled={busy} searchable ariaDescribedBy='session-memory-dialog-hint' />
      </label>
      <p id='session-memory-dialog-hint' className='session-memory-hint'>这里有 {stores.length} 个可用记忆库；可以搜索名称或说明。保存后，从下一轮开始生效。</p>
      {error ? <div className='session-memory-error' role='alert'><AlertCircle size={14} aria-hidden='true' /><span>{error}</span></div> : null}
      <div className='session-memory-note'><Info size={15} aria-hidden='true' /><div>
        <p><strong>只改变这个会话之后读取与写入的记忆库。</strong>选择新记忆库后，后续普通回合会把它的条目注入模型上下文；MemoryWrite 也只能修改这个会话当前绑定的记忆库。</p>
        <p>切换不会复制、合并或删除记忆；原记忆库与其他会话仍保持原样。选择「不使用记忆库」会停止新的注入与写入，但已有记忆、对话、文件和工具记录都不会被删除。</p>
        <p>记忆是模型参考的背景资料，不一定被遵守，也可能过时；它不会增加权限、更改模型、预算、工具或步骤上限。保存本身不发起模型调用，也不会立即产生回复。</p>
      </div></div>
    </form>
  </Modal>;
}