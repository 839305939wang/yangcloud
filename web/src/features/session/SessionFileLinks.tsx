import { FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { workspaceFileHref } from '../../workspacePath';
import type { RecordedSessionFiles } from './turnFiles';

type Props = { sessionId: string; files: RecordedSessionFiles };

export default function SessionFileLinks({ sessionId, files }: Props) {
  if (!files.paths.length) return null;
  const hidden = files.total - files.paths.length;
  return (
    <section className="aside-recorded-files" aria-label="最近记录的工作区文件">
      <div className="aside-recorded-files-head"><span>最近记录的写入</span><span>{files.total} 个文件{hidden > 0 ? ' · 显示最近 ' + files.paths.length + ' 个' : ''}</span></div>
      <p className="aside-recorded-files-note">来自已加载回合中成功完成的 Write / Edit；之后可能已被改动或删除，不包含 Bash 等方式产生的文件。</p>
      <div className="aside-recorded-files-list">
        {files.paths.map(path => (
          <Link key={path} to={workspaceFileHref(sessionId, path)} className="aside-recorded-file" title={'打开工作区文件：' + path + '（之后可能已被改动或删除）'} aria-label={'打开已记录的工作区文件：' + path + '。之后可能已被改动或删除。'}>
            <FileText size={13} aria-hidden="true" /><span>{path}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
