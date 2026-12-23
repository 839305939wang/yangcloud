export const WEB_LIMITS: {
  readonly timeoutMs: number; readonly rawBytes: number; readonly maxRedirects: number;
  readonly queryChars: number; readonly countMax: number; readonly urlChars: number;
  readonly defaultChars: number; readonly minChars: number; readonly maxChars: number;
  readonly maxOffset: number; readonly searchTitleChars: number; readonly searchSnippetChars: number;
};
export function isPublicAddress(value: unknown): boolean;
export function parsePublicUrl(raw: unknown): { url: URL; host: string };
export function decodeEntities(value: string): string;
export function extractReadableHtml(html: string, baseUrl?: string): { title: string; text: string };
export function parseSearchResults(html: string, limit?: number): { title: string; url: string; snippet: string }[];
export function webFetchTool(input: unknown, options?: { signal?: AbortSignal }): Promise<{ text: string; isError: boolean }>;
export function webSearchTool(input: unknown, options?: { signal?: AbortSignal }): Promise<{ text: string; isError: boolean }>;
