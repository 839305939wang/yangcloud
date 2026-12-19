import { Button, ConfirmModal, Field, Modal } from '../../components';

type Props = {
  archiveOpen: boolean; onCloseArchive: () => void; onConfirmArchive: () => void; archiving: boolean;
  renameOpen: boolean; onCloseRename: () => void; renameValue: string; setRenameValue: (value: string) => void; renaming: boolean; onRename: () => void;
};

export default function SessionDialogs(props: Props) {
  const { archiveOpen, onCloseArchive, onConfirmArchive, archiving, renameOpen, onCloseRename, renameValue, setRenameValue, renaming, onRename } = props;
  return (<>
      <ConfirmModal open={archiveOpen} onClose={onCloseArchive} onConfirm={onConfirmArchive} title="归档这个会话？" description="归档后将不再接受新消息，默认会话列表也不再显示它。历史事件与工作区文件会保留。" confirmLabel="确认归档" danger loading={archiving} />
      <Modal open={renameOpen} onClose={onCloseRename} title="重命名会话" size="sm" footer={<><Button onClick={onCloseRename}>取消</Button><Button variant="primary" onClick={onRename} loading={renaming} disabled={!renameValue.trim()}>保存</Button></>}>
        <Field label="会话标题" required><input className="input" autoFocus value={renameValue} onChange={e => setRenameValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void onRename(); }} maxLength={200} placeholder="例如：搭建一个个人博客" /></Field>
      </Modal>
  </>);
}