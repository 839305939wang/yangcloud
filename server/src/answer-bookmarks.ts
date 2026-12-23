// Saved answers are references to immutable canonical messages, never copies of model output.
export const BOOKMARK_EXCERPT_CHARS = 200;

function record(value: unknown): Record<string, any> { return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {}; }

/** Read the public assistant text shape: a string or text blocks (other blocks are not answers). */
export function answerTextFromPayload(payload: unknown): string {
  let parsed: any;
  try { parsed = typeof payload === 'string' ? JSON.parse(payload) : payload; } catch { return ''; }
  const content = record(parsed).content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((raw: unknown) => { const block = record(raw); return block.type === 'text' ? String(block.text || '') : ''; }).join('');
}

// Same normalized tool-protocol envelope as the Runtime/frontend answer-integrity check.
const DSML_TOOL_PROTOCOL = /<\s*[|\uFF5C]+\s*DSML\s*[|\uFF5C]+\s*(?:tool_calls?|calls|invoke|parameter|function_calls?|tool_call)\b/i;
const XML_TOOL_PROTOCOL_OPEN = /^<\s*(?:tool_calls?|function_calls?|invoke)\b/i;
const XML_TOOL_PROTOCOL_BODY = /<\s*(?:invoke|parameter|function_call|tool_call)\b/i;
const XML_TOOL_PROTOCOL_CLOSE = /<\s*\/\s*(?:tool_calls?|function_calls?|invoke|parameter)\s*>/i;

export function isLeakedAnswerText(value: unknown): boolean {
  const text = String(value ?? '').replace(/^\uFEFF/, '').normalize('NFKC').trim();
  if (!text) return false;
  if (DSML_TOOL_PROTOCOL.test(text)) return true;
  return XML_TOOL_PROTOCOL_OPEN.test(text) && XML_TOOL_PROTOCOL_BODY.test(text) && XML_TOOL_PROTOCOL_CLOSE.test(text);
}

/** A readable answer is a canonical agent.message with non-blank assistant text, not a leaked protocol envelope. */
export function readableAnswerFromEvent(type: unknown, payload: unknown): string | null {
  if (type !== 'agent.message') return null;
  const text = answerTextFromPayload(payload);
  if (!text.trim() || isLeakedAnswerText(text)) return null;
  return text;
}

/** Small, explicitly lossy list preview; the detail endpoint returns the unchanged canonical answer. */
export function bookmarkExcerpt(text: string, max = BOOKMARK_EXCERPT_CHARS): string {
  const plain = text.replace(/\x60\x60\x60[a-z0-9_-]*\n?/gi, ' ').replace(/^#{1,6}\s+/gm, '').replace(/[*_\x60>]+/g, '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(plain);
  return chars.length > max ? chars.slice(0, max - 1).join('').trimEnd() + '…' : plain;
}

