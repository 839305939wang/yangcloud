// Pure URL boundary for workspace file links emitted by the session timeline.
// The host file APIs remain authoritative for existence, tenant ownership and path traversal.
const MAX_LINK_PATH_LENGTH = 2048;

export function normalizeWorkspaceFilePath(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > MAX_LINK_PATH_LENGTH || value.includes('\0')) return null;
  let relative = value.trim().replace(/\\/g, '/');
  if (relative === '/workspace' || relative === '/data') return null;
  if (relative.startsWith('/workspace/')) relative = relative.slice('/workspace/'.length);
  else if (relative.startsWith('/data/')) relative = relative.slice('/data/'.length);
  else if (relative.startsWith('/')) return null;
  if (relative.startsWith('/')) return null;
  const parts: string[] = [];
  for (const part of relative.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) return null; parts.pop(); continue; }
    parts.push(part);
  }
  return parts.length ? parts.join('/') : null;
}

export function workspaceFileHref(sessionId: string, path: string): string {
  return '/files?session=' + encodeURIComponent(sessionId) + '&path=' + encodeURIComponent(path);
}
