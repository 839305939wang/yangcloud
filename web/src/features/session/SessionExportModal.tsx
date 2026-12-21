import { useRef, useState } from 'react';
import { AlertCircle, Braces, CheckCircle2, FileText, Info, Loader2 } from 'lucide-react';
import { Button, Modal } from '../../components';
import { downloadConsoleFile, errorMessage, type ConsoleDownloadResult } from '../../api';

type Format = 'markdown' | 'json';
type Props = { onClose: () => void; session: { id: string; title: string } };

function byteSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

export default function SessionExportModal({ onClose, session }: Props) {
  const [busy, setBusy] = useState<Format | null>(null);
  const inFlight = useRef(false);
  const [result, setResult] = useState<(ConsoleDownloadResult & { format: Format }) | null>(null);
  const [error, setError] = useState('');

  async function download(format: Format): Promise<void> {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    setBusy(format); setResult(null); setError('');
    try {
      const fallback = 'yangcloud-session-' + session.id + '.' + (format === 'json' ? 'json' : 'md');
      const downloaded = await downloadConsoleFile('/sessions/' + encodeURIComponent(session.id) + '/export?format=' + format, fallback);
      setResult({ ...downloaded, format });
    } catch (e: any) { setError(errorMessage(e)); }
    finally { inFlight.current = false; setBusy(null); }
  }

  return (
    <Modal open onClose={onClose} title="导出会话记录" subtitle="保存一份可阅读、可分享的记录快照" size="md" className="session-export-modal" footer={<Button onClick={onClose}>关闭</Button>}>
      <p className="session-export-intro">把这份会话下载到本地。导出只读取已保存的记录，不会暂停正在运行的回合，也不会消耗模型额度。</p>
      <div className="session-export-choices" aria-label="选择导出格式">
        <button type="button" className="export-choice" onClick={() => void download('markdown')} aria-disabled={busy !== null} aria-busy={busy === 'markdown'}>
          <span className="export-choice-icon">{busy === 'markdown' ? <Loader2 className="spin" size={19} /> : <FileText size={19} />}</span>
          <span className="export-choice-copy"><strong>Markdown</strong><span>适合阅读、归档和粘贴到文档</span></span>
          <span className="export-choice-ext">.md</span>
        </button>
        <button type="button" className="export-choice export-choice-json" onClick={() => void download('json')} aria-disabled={busy !== null} aria-busy={busy === 'json'}>
          <span className="export-choice-icon">{busy === 'json' ? <Loader2 className="spin" size={19} /> : <Braces size={19} />}</span>
          <span className="export-choice-copy"><strong>JSON</strong><span>适合程序处理或导入其他工具</span></span>
          <span className="export-choice-ext">.json</span>
        </button>
      </div>
      {result ? <div className="notice notice-success export-status" role="status"><CheckCircle2 size={16} /><div><strong>{result.format === 'json' ? 'JSON' : 'Markdown'} 文件已开始下载</strong><code>{result.filename}</code><span>{result.items !== null ? '共 ' + result.items.toLocaleString('zh-CN') + ' 条记录 · ' : ''}{byteSize(result.bytes)}</span></div></div> : null}
      {error ? <div className="notice notice-error export-status" role="alert"><AlertCircle size={16} /><div><strong>导出未完成</strong><span>{error}</span></div></div> : null}
      <div className="export-boundary">
        <div className="export-boundary-title"><Info size={14} /> 导出前请留意</div>
        <ul>
          <li>包含对话、工具调用与输出、错误及回合结束原因；图片只保留文件引用与尺寸等元数据。</li>
          <li><strong>这是记录快照，不是备份。</strong>不包含工作区文件、图片原图、模型思考、系统提示或环境变量，也不能用于恢复会话。</li>
          <li>工具输出可能包含敏感信息，分享或上传前请先检查。</li>
        </ul>
      </div>
    </Modal>
  );
}
