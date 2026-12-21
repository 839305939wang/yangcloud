import { Button, ConfirmModal, Field, Modal } from '../../components';
import { useUnsavedChanges } from '../../unsaved';
import SessionExportModal from './SessionExportModal';

type Props = {
  archiveOpen: boolean; onCloseArchive: () => void; onConfirmArchive: () => void; archiving: boolean;
  reclaimOpen: boolean; onCloseReclaim: () => void; onConfirmReclaim: () => void; reclaiming: boolean;
  renameOpen: boolean; onCloseRename: () => void; originalTitle: string; renameValue: string; setRenameValue: (value: string) => void; renaming: boolean; onRename: () => void;
  exportOpen: boolean; onCloseExport: () => void; exportSession: { id: string; title: string };
};

export default function SessionDialogs(props: Props) {
  const { archiveOpen, onCloseArchive, onConfirmArchive, archiving, reclaimOpen, onCloseReclaim, onConfirmReclaim, reclaiming, renameOpen, onCloseRename, originalTitle, renameValue, setRenameValue, renaming, onRename, exportOpen, onCloseExport, exportSession } = props;
  const renameDirty = renameOpen && renameValue !== originalTitle;
  useUnsavedChanges(renameDirty, { title: '放弃新的会话标题？', description: '新的会话标题还没有保存。离开后仍会保留原标题。', confirmLabel: '放弃标题并离开' });
  return (<>
      {exportOpen ? <SessionExportModal onClose={onCloseExport} session={exportSession} /> : null}
      <ConfirmModal open={archiveOpen} onClose={onCloseArchive} onConfirm={onConfirmArchive} title="归档这个会话？" description="归档后将暂停使用，默认会话列表也不再显示它。历史事件与工作区文件会保留，之后可随时恢复；恢复后下一条消息或打开终端时会从持久工作区自动启动沙箱。" confirmLabel="确认归档" danger loading={archiving} />
      <ConfirmModal open={reclaimOpen} onClose={onCloseReclaim} onConfirm={onConfirmReclaim} title="立即回收这个空闲沙箱？" description="这会立即停止并移除空闲的沙箱容器，释放运行资源。会话历史、工作区文件与命名卷会保留；内存中未保存的进程状态会丢失。下一条消息或打开终端时，会从持久工作区自动恢复。" confirmLabel="回收空闲沙箱" loading={reclaiming} />
      <Modal open={renameOpen} onClose={onCloseRename} title="重命名会话" size="sm" closeGuard={renameDirty ? { title: '放弃新的会话标题？', description: '新的会话标题还没有保存。关闭后仍会保留原标题。', confirmLabel: '放弃标题并关闭' } : undefined} footer={requestClose => <><Button onClick={() => requestClose()}>取消</Button><Button variant="primary" onClick={onRename} loading={renaming} disabled={!renameValue.trim()}>保存</Button></>}>
        <Field label="会话标题" required><input className="input" autoFocus value={renameValue} onChange={e => setRenameValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void onRename(); }} maxLength={200} placeholder="例如：搭建一个个人博客" /></Field>
      </Modal>
  </>);
}
