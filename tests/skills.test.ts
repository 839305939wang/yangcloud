import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import yazl from 'yazl';
import {
  buildSkillManifest, parseSkillManifest, skillBody, createSkillArchive, readSkillUpload,
  safeSkillPath, SkillPackageError, SKILL_UNCOMPRESSED_MAX,
} from '../server/src/skill-package.ts';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-skills-'));
process.env.YANGCLOUD_DATA_DIR = temp;
// All tests use an isolated database plus invalid provider keys; no external call is made.
process.env.OPENCODE_GO_API_KEY = 'invalid-skill-test'; process.env.DEEPSEEK_API_KEY = 'invalid-skill-test';

let passed = 0; let failed = 0;
async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e: any) { failed++; console.error('  ✗ ' + name + '\n    ' + String(e?.stack || e).split('\n').slice(0, 5).join('\n    ')); }
}
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function rejects(fn: () => Promise<unknown> | unknown, fragment: string, label: string): Promise<void> {
  try { await fn(); } catch (e: any) { expect(e instanceof SkillPackageError, label + ': wrong error ' + e); expect(String(e.message).includes(fragment), label + ': expected message containing ' + fragment + ', got ' + e.message); return; }
  throw new Error(label + ': expected rejection');
}

try {
  console.log('YangCloud Skill tests — isolated store, package validation and on-demand activation');

  await check('manifest requires valid YAML frontmatter, identifier and description with bounded sizes', () => {
    const m = buildSkillManifest('quality-gate', '发布前核对：事实、边界、验证。', '第一步：读取清单。\n第二步：执行测试。');
    const parsed = parseSkillManifest(m);
    eq(parsed.name, 'quality-gate', 'name'); eq(parsed.description, '发布前核对：事实、边界、验证。', 'unicode description');
    expect(skillBody(m).includes('第二步：执行测试。'), 'body preserved');
    expect(parseSkillManifest('\uFEFF' + m).name === 'quality-gate', 'BOM accepted');
    for (const [input, label] of [
      ['', 'empty'], ['# no frontmatter', 'plain text'], ['---\nname: Upper\ndescription: x\n---\nbody', 'uppercase name'],
      ['---\nname: x\ndescription: ""\n---\nbody', 'empty description'], ['---\nname: x\n---\nbody', 'missing description'],
      ['---\nname: x\ndescription: one\ndescription: two\n---\nbody', 'duplicate key'],
      ['---\nname: ' + 'a'.repeat(65) + '\ndescription: x\n---\nbody', 'long name'],
      ['---\nname: x\ndescription: ' + 'd'.repeat(5121) + '\n---\nbody', 'long description'],
    ] as [string, string][]) { let err: any; try { parseSkillManifest(input); } catch (e) { err = e; } expect(err instanceof SkillPackageError, 'must reject ' + label); }
    let err: any; try { parseSkillManifest('---\nname: x\ndescription: x\n---\n' + 'b'.repeat(512 * 1024)); } catch (e) { err = e; } expect(err instanceof SkillPackageError, 'oversized manifest rejected');
  });

  await check('safe relative Skill paths reject traversal, absolute paths, backslashes, colon and duplicate files', () => {
    eq(safeSkillPath('ok/SKILL.md'), 'ok/SKILL.md', 'valid relative path'); eq(safeSkillPath('folder/', true), 'folder', 'directory entry normalizes');
    for (const p of ['/etc/passwd', '../x/SKILL.md', 'a/../b', 'a/./b', 'a//b', 'a\\b', 'C:\\evil', 'a\0b', '.', '..']) {
      let err: any; try { safeSkillPath(p.replace('\\0', '\0')); } catch (e) { err = e; } expect(err instanceof SkillPackageError, 'unsafe path accepted: ' + p);
    }
    let err: any; try { createSkillArchive([{ path: 'a/x', data: Buffer.from('1') }, { path: 'a/x', data: Buffer.from('2') }]); } catch (e) { err = e; } expect(err instanceof SkillPackageError, 'duplicate archive path');
    const a = createSkillArchive([{ path: 'a/one.txt', data: Buffer.from('same') }]); const b = createSkillArchive([{ path: 'a/one.txt', data: Buffer.from('same') }]); expect(a.equals(b), 'archive generation is deterministic');
    expect(a.subarray(0, 4).toString('hex') === '504b0304', 'local ZIP header'); expect(a.subarray(-22, -18).toString('hex') === '504b0506', 'EOCD record');
  });

  await check('bare multipart file tree becomes canonical package with display title, metadata and immutable name', async () => {
    const name = 'evidence-first'; const m = buildSkillManifest(name, '先证据后结论', '正文：先运行测试。');
    const pkg = await readSkillUpload([{ originalname: name + '/SKILL.md', buffer: Buffer.from(m) }, { originalname: name + '/scripts/check.sh', buffer: Buffer.from('echo ok\n') }], { display_title: '证据优先', metadata: '{"tier":"core"}' });
    eq(pkg.name, name, 'package name'); eq(pkg.directory, name, 'directory'); eq(pkg.displayTitle, '证据优先', 'display title'); eq(pkg.metadata?.tier, 'core', 'metadata'); eq(pkg.files.length, 2, 'two files stored'); eq(pkg.manifest, m, 'manifest canonical'); eq(pkg.contentSize, pkg.archive.length, 'size is archive bytes');
    eq(pkg.contentSha256, crypto.createHash('sha256').update(pkg.archive).digest('hex'), 'sha256 covers archive');
    eq((await readSkillUpload([{ originalname: name + '/SKILL.md', buffer: Buffer.from(m) }])).displayTitle, name, 'default title is identifier');
    await rejects(() => readSkillUpload([{ originalname: name + '/SKILL.md', buffer: Buffer.from(m) }, { originalname: 'other/readme.md', buffer: Buffer.from('x') }]), '只有一个顶级目录', 'multiple roots');
    await rejects(() => readSkillUpload([{ originalname: 'other/SKILL.md', buffer: Buffer.from(m) }]), '必须等于', 'directory mismatch');
    await rejects(() => readSkillUpload([{ originalname: name + '/README.md', buffer: Buffer.from('x') }]), '缺少', 'missing manifest');
    await rejects(() => readSkillUpload([{ originalname: '../evil/SKILL.md', buffer: Buffer.from(m) }]), '不得包含', 'traversal bare filename');
    await rejects(() => readSkillUpload([{ originalname: name + '/SKILL.md', buffer: Buffer.from(m) }], { metadata: '[]' }), 'JSON 对象', 'non-object metadata');
    await rejects(() => readSkillUpload([{ originalname: name + '/SKILL.md', buffer: Buffer.from(m) }], { display_title: '   ' }), 'display_title', 'blank title');
    await rejects(() => readSkillUpload([{ originalname: name + '/SKILL.md', buffer: Buffer.from(m) }], { display_title: 'x'.repeat(256) }), 'display_title', 'long title');
    await rejects(() => readSkillUpload([{ originalname: name + '/big.bin', buffer: Buffer.alloc(SKILL_UNCOMPRESSED_MAX + 1) }]), '50MB', 'uncompressed size cap');
    await rejects(() => readSkillUpload([]), '缺少 files', 'empty upload');
  });

  await check('ZIP upload round-trips and rejects traversal names, CRC damage and bad archive bytes', async () => {
    const name = 'zip-skill'; const m = buildSkillManifest(name, '压缩技能', '正文：压缩包。'); const zipped = createSkillArchive([{ path: name + '/SKILL.md', data: Buffer.from(m) }, { path: name + '/notes.txt', data: Buffer.from('note') }]);
    const pkg = await readSkillUpload([{ originalname: 'custom-upload.zip', buffer: zipped }], { display_title: '压缩上传' });
    eq(pkg.name, name, 'zip name'); eq(pkg.displayTitle, '压缩上传', 'title'); expect(pkg.archive.equals(zipped), 'original immutable zip bytes kept'); eq(pkg.files.length, 2, 'extracted files');
    const damaged = Buffer.from(zipped); const at = damaged.indexOf(Buffer.from('正文：压缩包')); expect(at > 0, 'locate stored body'); damaged[at + 3] ^= 0xff;
    await rejects(() => readSkillUpload([{ originalname: 'damaged.zip', buffer: damaged }]), 'CRC', 'CRC corruption');
    const unsafe = Buffer.from(zipped); const from = Buffer.from(name + '/SKILL.md'); const to = Buffer.from('../evilna/SKILL.md'); eq(from.length, to.length, 'same-length traversal fixture');
    for (let i = unsafe.indexOf(from); i !== -1; i = unsafe.indexOf(from, i + 1)) unsafe.set(to, i);
    await rejects(() => readSkillUpload([{ originalname: 'traversal.zip', buffer: unsafe }]), 'invalid relative path', 'ZIP traversal filename rejected by strict extraction');
    await rejects(() => readSkillUpload([{ originalname: 'not-zip.zip', buffer: Buffer.from('not a zip') }]), 'ZIP', 'invalid zip');
    await rejects(() => readSkillUpload([{ originalname: 'empty.zip', buffer: Buffer.alloc(0) }]), '为空', 'empty zip');
  });

  await check('standard DEFLATE ZIP produced by an external compressor is accepted', async () => {
    const name = 'deflated-skill'; const d = { name, description: '标准压缩包', body: '这是一段可压缩的重复文本。'.repeat(80) };
    const buf = await new Promise<Buffer>((resolve, reject) => { const z = new yazl.ZipFile(); z.addBuffer(Buffer.from(buildSkillManifest(d.name, d.description, d.body)), d.name + '/SKILL.md', { compress: true }); z.end(); const chunks: Buffer[] = []; z.outputStream.on('data', (c: Buffer) => chunks.push(c)); z.outputStream.on('error', reject); z.outputStream.on('end', () => resolve(Buffer.concat(chunks))); });
    expect(buf[8] === 8, 'fixture uses DEFLATE method'); const pkg = await readSkillUpload([{ originalname: 'external.zip', buffer: buf }]);
    eq(pkg.description, d.description, 'description from compressed zip'); expect(skillBody(pkg.manifest).includes('重复文本'), 'compressed body decoded'); eq(pkg.displayTitle, 'external', 'zip basename default title');
  });

  const db = await import('../server/src/db.ts');
  const svc = await import('../server/src/services/skill-service.ts');
  const runner = await import('../server/src/runner.ts');
  const agentSvc = await import('../server/src/services/agent-service.ts');
  db.initDb();
  const ws = db.provisionWorkspace('Skill 测试工作区 A'); const wsB = db.provisionWorkspace('Skill 测试工作区 B');
  const first = await readSkillUpload([{ originalname: 'release-audit/SKILL.md', buffer: Buffer.from(buildSkillManifest('release-audit', '发布前核对证据', 'RELEASE-AUDIT-BODY-MARKER：逐项核对测试、事实与风险。')) }], { display_title: '发布核对' });
  const second = await readSkillUpload([{ originalname: 'tone-guide/SKILL.md', buffer: Buffer.from(buildSkillManifest('tone-guide', '调整说明语气', 'TONE-GUIDE-BODY-MARKER：先结论后细节。')) }], { display_title: '表达指南' });
  const createdA = svc.createSkill(ws, first); const createdTone = svc.createSkill(ws, second); const v1 = createdA.version.version;
  const pinnedV1 = [{ type: 'custom', skill_id: createdA.skill.id, version: v1 }]; const follow = [{ type: 'custom', skill_id: createdA.skill.id }];

  await check('legacy flat Skills are materialized once as immutable version snapshots', () => {
    const seeded = db.all<any>('SELECT * FROM skills WHERE workspace_id = ? AND latest_version IS NOT NULL AND id NOT IN (?, ?) ORDER BY id', ws, createdA.skill.id, createdTone.skill.id); eq(seeded.length, 2, 'two seeded Skills materialized for new workspace');
    for (const s of seeded) { const versions = db.all<any>('SELECT * FROM skill_versions WHERE skill_id = ? AND workspace_id = ?', s.id, ws); eq(versions.length, 1, 'legacy materialized once'); expect(versions[0].archive.length > 0 && versions[0].content_size === versions[0].archive.length, 'legacy snapshot has archive'); }
    const before = db.get<any>('SELECT COUNT(*) AS n FROM skill_versions')!.n; db.materializeLegacySkills(ws); db.materializeLegacySkills(); eq(db.get<any>('SELECT COUNT(*) AS n FROM skill_versions')!.n, before, 'migration idempotent');
  });

  await check('turn-start resolution honors binding version, latest advancement, disable and workspace isolation', () => {
    const resolved = svc.resolveBoundSkills(ws, follow); eq(resolved.length, 1, 'latest resolves'); eq(resolved[0].version, v1, 'v1 active'); expect(resolved[0].manifest.includes('RELEASE-AUDIT-BODY-MARKER'), 'v1 body');
    const v2 = svc.appendSkillVersion(ws, createdA.skill.id, first).version; expect(v2 !== v1 && BigInt(v2) > BigInt(v1), 'v2 monotonic');
    eq(svc.resolveBoundSkills(ws, follow)[0].version, v2, 'unpinned binding follows latest at next resolution');
    const old = svc.resolveBoundSkills(ws, pinnedV1); eq(old[0].version, v1, 'pinned binding stays on v1'); expect(!old[0].manifest.includes('v2-new') && old[0].content_sha256 === createdA.version.content_sha256, 'pinned snapshot unchanged');
    // Name immutability applies to frontmatter.name, even when display_title is supplied for a new version.
    let immutable: any; try { svc.appendSkillVersion(ws, createdA.skill.id, second); } catch (e) { immutable = e; } expect(immutable && immutable.status === 400 && immutable.type === 'invalid_request_error', 'append with different package name rejected');
    svc.setSkillEnabled(ws, createdA.skill.id, false); eq(svc.resolveBoundSkills(ws, follow).length, 0, 'disabled Skill is not resolved'); eq(svc.resolveBoundSkills(ws, pinnedV1).length, 0, 'disabled pinned Skill is not resolved'); svc.setSkillEnabled(ws, createdA.skill.id, true);
    eq(svc.resolveBoundSkills(wsB, follow).length, 0, 'other workspace cannot resolve Skill'); let cross: any; try { svc.normalizeSkillBindings(wsB, follow); } catch (e) { cross = e; } expect(cross && cross.status === 400, 'cross-workspace binding rejected at validation');
    eq(svc.normalizeSkillBindings(ws, follow)[0].version, undefined, 'latest binding omits pinned version'); eq(svc.normalizeSkillBindings(ws, pinnedV1)[0].version, v1, 'explicit version retained');
  });

  await check('Agent prompt sees only bound Skill names/descriptions until matching Skill tool activation', () => {
    const bound = svc.resolveBoundSkills(ws, [{ type: 'custom', skill_id: createdA.skill.id, version: v1 }, { type: 'custom', skill_id: createdTone.skill.id }]);
    eq(bound.length, 2, 'two bound snapshots'); const activated = new Map<string, any>();
    const agent: any = { system_prompt: 'BASE-AGENT-PROMPT', tools: JSON.stringify([{ type: 'agent_toolset_20260401', enabled_tools: ['Read', 'Skill'] }]) };
    const session: any = { workspace_id: ws, memory_store_id: null, resources: '[]' }; const before = runner.buildSystemPrompt(session, agent, bound, activated);
    expect(before.includes('BASE-AGENT-PROMPT') && before.includes('可用技能（按需激活）'), 'base prompt and menu included'); expect(before.includes('release-audit') && before.includes('发布前核对证据') && before.includes('tone-guide'), 'names and descriptions visible');
    expect(!before.includes('RELEASE-AUDIT-BODY-MARKER') && !before.includes('TONE-GUIDE-BODY-MARKER'), 'bodies not eagerly injected');
    expect(!runner.enabledToolNames(agent).includes('Skill'), 'Skill is not treated as a configurable core tool');
    let r = runner.activateBoundSkill(bound, activated, { name: 'release-audit' }); eq(r.isError, false, 'activation succeeds'); eq(activated.size, 1, 'only requested Skill activated'); expect(r.text.includes('RELEASE-AUDIT-BODY-MARKER') && r.text.includes(v1), 'tool result carries full body and version');
    const after = runner.buildSystemPrompt(session, agent, bound, activated); expect(after.includes('已激活的技能') && after.includes('RELEASE-AUDIT-BODY-MARKER'), 'activated body enters later model context'); expect(!after.includes('TONE-GUIDE-BODY-MARKER'), 'unrelated Skill remains inactive');
    eq(runner.activateBoundSkill(bound, activated, { name: 'release-audit' }).isError, false, 'repeat activation is safe'); eq(activated.size, 1, 'duplicate activation does not add another entry');
    for (const bad of [{ name: 'not-bound' }, { name: '' }, {}, null]) { const denied = runner.activateBoundSkill(bound, activated, bad); eq(denied.isError, true, 'invalid activation rejected'); }
    eq(activated.size, 1, 'failed activation leaves map unchanged'); expect(!JSON.stringify(activated).includes('TONE-GUIDE-BODY-MARKER'), 'denied call did not load second body');
    expect(!runner.buildSystemPrompt(session, agent, bound, new Map()).includes('RELEASE-AUDIT-BODY-MARKER'), 'activation does not persist into a fresh turn context');
    eq(runner.SKILL_TOOL_DEFINITION.name, 'Skill', 'Skill tool name'); eq(JSON.stringify(runner.SKILL_TOOL_DEFINITION.parameters.required), JSON.stringify(['name']), 'Skill tool schema requires name');
  });

  await check('persisted Agent snapshots decode Skill bindings; legacy string-encoded snapshots still resolve', () => {
    const aid = 'agent_snapshot_test'; const ts = new Date().toISOString();
    db.run('INSERT INTO agents (id, workspace_id, name, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', aid, ws, '快照回归', 'opencode-go:deepseek-v4.1-flash', ts, ts);
    db.run('UPDATE agents SET skills = ?, tools = ?, mcp_servers = ?, metadata = ? WHERE id = ?', JSON.stringify(follow), JSON.stringify([{ type: 'agent_toolset_20260401', enabled_tools: ['Read'] }]), '[]', '{"origin":"skill-test"}', aid);
    const saved = db.get<any>('SELECT * FROM agents WHERE id = ?', aid);
    agentSvc.persistAgentSnapshot(saved);
    const frozen = JSON.parse(db.get<any>('SELECT snapshot FROM agent_versions WHERE agent_id = ? AND version = 1', aid).snapshot);
    expect(Array.isArray(frozen.skills) && frozen.skills.length === 1, 'frozen skills are a JSON array');
    eq(frozen.skills[0].skill_id, createdA.skill.id, 'binding preserved in snapshot');
    expect(Array.isArray(frozen.tools) && frozen.tools[0].enabled_tools[0] === 'Read', 'tools decoded in snapshot');
    expect(Array.isArray(frozen.mcp_servers) && frozen.metadata.origin === 'skill-test', 'other JSON fields decoded');
    const expected = db.get<any>('SELECT latest_version FROM skills WHERE id = ?', createdA.skill.id).latest_version;
    eq(runner.boundSkillsFromSnapshot(ws, frozen)[0]?.version, expected, 'normalized snapshot resolves latest enabled Skill at turn start');
    const legacy = { ...frozen, skills: JSON.stringify(follow) };
    eq(runner.boundSkillsFromSnapshot(ws, legacy)[0]?.version, expected, 'historical string-encoded snapshot remains runnable');
    eq(runner.boundSkillsFromSnapshot(ws, { ...frozen, skills: null }).length, 0, 'missing bindings resolve to none');
  });
} finally {
  try { (await import('../server/src/db.ts')).db.close(); } catch {}
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
}

console.log('\nSkill tests: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exitCode = 1;
