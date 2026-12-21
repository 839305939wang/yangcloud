import path from 'node:path';

/** Hard bound for one console download. Larger files are refused before streaming. */
export const WORKSPACE_DOWNLOAD_MAX_BYTES = 32 * 1024 * 1024;

export function isWorkspaceDownloadWithinLimit(size: number): boolean {
  return Number.isSafeInteger(size) && size >= 0 && size <= WORKSPACE_DOWNLOAD_MAX_BYTES;
}

/** Build an RFC 6266/5987 attachment header; never pass user-controlled bytes into header syntax. */
export function workspaceDownloadContentDisposition(input: string): string {
  const leaf = path.posix.basename(String(input).replace(/\\/g, '/')).normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '_');
  const safe = leaf && leaf !== '.' && leaf !== '..' ? leaf : 'download';
  const extMatch = /\.([A-Za-z0-9]{1,12})$/.exec(safe);
  const ext = extMatch ? extMatch[0].toLowerCase() : '';
  const stem = extMatch ? safe.slice(0, -extMatch[0].length) : safe;
  const asciiStem = stem.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._ -]+/g, '_').replace(/\s+/g, ' ').replace(/^[._ -]+|[._ -]+$/g, '').slice(0, 80).replace(/[._ -]+$/g, '');
  const fallback = (asciiStem || 'download') + ext;
  const encoded = encodeURIComponent(safe).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return 'attachment; filename="' + fallback + '"; filename*=UTF-8\'\'' + encoded;
}
