import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';

// Narrow structural view of mdast nodes used by the plain-text read model.
type MdNode = { type: string; value?: string; children?: MdNode[]; alt?: string | null; url?: string; ordered?: boolean | null; start?: number | null; checked?: boolean | null; label?: string | null; identifier?: string | null };

const parser = unified().use(remarkParse).use(remarkGfm);
const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', mdash: '—', ndash: '–', hellip: '…', middot: '·', copy: '©', reg: '®', trade: '™' };

/** Decode common HTML character references so literal Markdown survives as readable text, not entity syntax. */
function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, name: string) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[name.toLowerCase()] ?? match;
  });
}

function inlineChildren(node: MdNode): string { return (node.children || []).map(inlineText).join(''); }

function inlineText(node: MdNode): string {
  switch (node.type) {
    case 'text': return decodeEntities(node.value || '').replace(/[ \t\r\n]+/g, ' ');
    case 'inlineCode': return node.value || '';
    case 'break': return '\n';
    case 'emphasis': case 'strong': case 'delete': return inlineChildren(node);
    case 'link': {
      const label = inlineChildren(node).trim();
      const url = (node.url || '').trim();
      if (!url || url === label || url === 'mailto:' + label || url === 'http://' + label || url === label + '/') return label || url;
      return label ? label + ' (' + url + ')' : url;
    }
    case 'image': {
      const alt = decodeEntities(node.alt || '').replace(/\s+/g, ' ').trim();
      return alt ? '[图片：' + alt + ']' : '[图片]';
    }
    case 'footnoteReference': return '[脚注 ' + (node.label || node.identifier || '') + ']';
    case 'html': return (node.value || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '');
    default: return node.children ? inlineChildren(node) : decodeEntities(node.value || '');
  }
}

function prefixLines(text: string, prefix: string): string { return text.split('\n').map(line => prefix + line).join('\n'); }

function renderBlocks(nodes: MdNode[]): string { return nodes.map(renderBlock).filter(Boolean).join('\n\n'); }

function renderList(node: MdNode, depth: number): string {
  const ordered = !!node.ordered;
  const start = typeof node.start === 'number' ? node.start : 1;
  return (node.children || []).map((item, index) => renderListItem(item, ordered ? (start + index) + '. ' : item.checked != null ? '' : '• ', depth)).join('\n');
}

function renderListItem(item: MdNode, marker: string, depth: number): string {
  const base = '  '.repeat(depth) + marker;
  const check = item.checked === true ? '☑ ' : item.checked === false ? '☐ ' : '';
  const continuation = ' '.repeat(base.length + check.length);
  const children = item.children || [];
  let out = '';
  for (const child of children) {
    if (child.type === 'paragraph' && !out) {
      out = base + check + inlineText(child).trim().replace(/\n/g, '\n' + continuation);
    } else if (child.type === 'list') {
      const nested = renderList(child, depth + 1);
      out += (out ? '\n' : base + check.trimEnd()) + nested;
    } else {
      const rendered = renderBlock(child);
      if (!rendered) continue;
      out += (out ? '\n\n' : base + check.trimEnd()) + prefixLines(rendered, continuation);
    }
  }
  return out || (base + check).trimEnd();
}

function renderBlock(node: MdNode): string {
  switch (node.type) {
    case 'paragraph': return inlineText(node).replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').trim();
    case 'heading': return inlineText(node).trim();
    case 'blockquote': return renderBlocks(node.children || []);
    case 'list': return renderList(node, 0);
    case 'listItem': return renderListItem(node, '• ', 0);
    case 'code': return (node.value || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    case 'table': return (node.children || []).map(row => (row.children || []).map(cell => inlineText(cell).replace(/\s*\n\s*/g, ' ').trim()).join('\t')).join('\n');
    case 'thematicBreak': return '────────';
    case 'footnoteDefinition': return '[脚注 ' + (node.label || node.identifier || '') + '] ' + renderBlocks(node.children || []);
    case 'html': return (node.value || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').trim();
    case 'definition': case 'yaml': return '';
    default: return node.children ? renderBlocks(node.children) : inlineText(node).trim();
  }
}

/**
 * Project one canonical readable answer into shareable plain text without changing the source.
 * Removes Markdown presentation syntax, keeps visible text/code and GFM table cells as tab-separated rows;
 * link destinations are retained once when they differ from the label. This is not a summary or a sanitizer.
 */
export function answerPlainText(markdown: string): string {
  if (typeof markdown !== 'string' || !markdown.trim()) return '';
  const tree = parser.parse(markdown.replace(/\r\n?/g, '\n')) as unknown as MdNode;
  const result = renderBlocks(tree.children || []);
  return result.trim() ? result.replace(/\n+$/, '') : '';
}
