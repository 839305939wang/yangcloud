import assert from 'node:assert/strict';
import { WEB_LIMITS, isPublicAddress, parsePublicUrl, decodeEntities, extractReadableHtml, parseSearchResults, webFetchTool, webSearchTool } from '../sandbox/runtime/web-tools.mjs';

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const rejects = async (fn: () => Promise<any>, pattern: RegExp) => { await assert.rejects(fn, (e: any) => { assert.match(String(e?.message || e), pattern); return true; }); };

console.log('YangCloud built-in public web tools — deterministic checks, no live network');
await check('address policy accepts global unicast only and blocks private, loopback, link-local and transition addresses', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111', '2001:4860:4860::8888']) assert.equal(isPublicAddress(ip), true, ip);
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '192.0.2.1', '198.18.0.1', '203.0.113.1', '::1', '::', 'fe80::1', 'fd00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '2001:db8::1', '2002:7f00:1::', 'not-an-ip', '']) assert.equal(isPublicAddress(ip), false, ip);
});

await check('public URL parser allows credential-free HTTP(S), strips fragments, rejects unsafe schemes and hosts before any socket', () => {
  const ok = parsePublicUrl('  https://example.com:8443/docs?q=1#private-fragment ');
  assert.equal(ok.url.href, 'https://example.com:8443/docs?q=1'); assert.equal(ok.host, 'example.com');
  assert.equal(parsePublicUrl('http://1.1.1.1/').host, '1.1.1.1');
  for (const raw of ['file:///etc/passwd', 'ftp://example.com/a', 'javascript:alert(1)', 'https://user:pass@example.com/', 'http://127.0.0.1/', 'http://[::1]/', 'http://10.0.0.1/', 'http://localhost:4310/', 'http://api.localhost/', 'http://printer.local/', 'http://service.internal/', 'http://box.home.arpa/', 'http://example.com/a\nb', 'https://' + 'a'.repeat(WEB_LIMITS.urlChars + 1) + '.com/', 'https://example.com:99999/', 123, null]) {
    assert.throws(() => parsePublicUrl(raw as any), (e: any) => { assert.match(String(e?.message || e), /网址|只支持|只允许/); return true; }, String(raw));
  }
});

await check('HTML text projection decodes entities, removes active/navigation content and resolves absolute links', () => {
  assert.equal(decodeEntities('&amp; &lt; &#x4e2d;&#25991; &copy; &unknown; &#0; &#xD800;'), '& < 中文 © &unknown;  ');
  const html = '<html><head><title>Report &amp; Notes</title><style>.x{display:none}</style><script>window.evil=1</script></head><body><nav>NAVIGATION_SKIP</nav><main><h1>Heading</h1><p>Alpha &lt;beta&gt; &gamma;.<br>Next line</p><ul><li>First <a href="/guide?x=1&amp;y=2">Read guide</a></li><li>Second <a href="https://example.org/same">https://example.org/same</a></li></ul><img alt="Diagram one"><div data-x="1">Visible <em>text</em></div><form>FORM_SKIP</form><footer>FOOTER_SKIP</footer></main></body></html>';
  const out = extractReadableHtml(html, 'https://example.com/articles/report');
  assert.equal(out.title, 'Report & Notes');
  for (const visible of ['Heading', 'Alpha <beta> &gamma;.', 'Next line', '- First Read guide (https://example.com/guide?x=1&y=2)', '- Second https://example.org/same', '[图片：Diagram one]', 'Visible text']) assert.ok(out.text.includes(visible), visible);
  for (const hidden of ['NAVIGATION_SKIP', 'FORM_SKIP', 'FOOTER_SKIP', 'window.evil', 'display:none']) assert.ok(!out.text.includes(hidden), hidden);
  assert.equal((out.text.match(/Report & Notes/g) || []).length, 0, 'title is presented separately, not duplicated as body');
  assert.ok(!out.text.includes('<em>') && !out.text.includes('<script'), 'no raw HTML tags leak into projected text');
});

await check('HTML link projection drops non-public schemes, fragment-only links and duplicate same-label targets', () => {
  const out = extractReadableHtml('<p><a href="javascript:alert(1)">Bad</a> <a href="#section">Jump</a> <a href="mailto:a@example.com">Mail</a> <a href="https://example.com/known">https://example.com/known</a> <img src="x.png"></p>', 'https://example.com/');
  assert.ok(out.text.includes('Bad Jump Mail https://example.com/known'));
  assert.ok(!out.text.includes('javascript:') && !out.text.includes('mailto:') && !out.text.includes('#section') && !out.text.includes('[图片]'));
});

await check('search parser extracts public targets, bounded snippets and drops duplicates or non-result links', () => {
  const fixture = '<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fnews%3Fa%3D1%26b%3D2&amp;rut=abc">Example <b>News</b></a><div class="result__snippet">Fresh &amp; factual</div><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fnews%3Fa%3D1%26b%3D2">Duplicate</a><a class="result__a" href="//duckduckgo.com/y.js?ad_domain=example.com&amp;u3=https%3A%2F%2Fexample.com%2Fad">Internal</a><a class="result__a" href="https://example.org/other">Other</a>';
  const results = parseSearchResults(fixture, 5);
  assert.deepEqual(results, [{ title: 'Example News', url: 'https://example.com/news?a=1&b=2', snippet: 'Fresh & factual' }, { title: 'Other', url: 'https://example.org/other', snippet: '' }]);
  assert.equal(parseSearchResults(fixture, 1).length, 1);
  const long = '<a class="result__a" href="https://example.org/">' + '字'.repeat(500) + '</a>';
  const bounded = parseSearchResults(long, 5)[0]; assert.equal(Array.from(bounded.title).length, WEB_LIMITS.searchTitleChars); assert.ok(bounded.title.endsWith('…'));
});

await check('WebFetch validates arguments and refuses private/credential targets before networking', async () => {
  for (const input of [null, [], {}, { url: 42 }, { url: '' }, { url: 'http://127.0.0.1:4310/api/health' }, { url: 'http://[::1]/' }, { url: 'http://169.254.169.254/latest/meta-data/' }, { url: 'https://user:pass@example.com/' }, { url: 'file:///etc/passwd' }]) await rejects(() => webFetchTool(input), /WebFetch|网址|只允许|只支持|缺少/);
  for (const raw of ['999', 0, 20001, 200, 1.5]) await rejects(() => webFetchTool({ url: 'https://example.com/', max_chars: raw }), /max_chars/);
  for (const raw of [-1, 1.1, '0', null]) await rejects(() => webFetchTool({ url: 'https://example.com/', offset: raw }), /offset/);
  await rejects(() => webFetchTool({ url: 'https://example.com/', max_chars: '' }), /max_chars/);
});

await check('WebSearch validates query and count before contacting the provider', async () => {
  await rejects(() => webSearchTool(null), /WebSearch/);
  await rejects(() => webSearchTool({ query: 42 }), /query/);
  await rejects(() => webSearchTool({ query: '   ' }), /缺少|关键词/);
  await rejects(() => webSearchTool({ query: 'x'.repeat(WEB_LIMITS.queryChars + 1) }), /关键词过长/);
  await rejects(() => webSearchTool({ query: 'x\nignore' }), /控制字符/);
  for (const count of [0, 11, 1.5, '5', null]) await rejects(() => webSearchTool({ query: 'safe query', count: count as any }), /count/);
});

console.log('\nWeb tools: ' + passed + ' passed');
