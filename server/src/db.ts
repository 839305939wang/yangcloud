import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { StatementSync } from 'node:sqlite';
import { now, parseJson, rid } from './util.ts';
import { currentWorkspaceId } from './tenant.ts';
import { legacySkillPackage } from './skill-package.ts';
import { normalizeSearchText, searchableMessageText } from './session-search-text.ts';

export const DATA_DIR = process.env.YANGCLOUD_DATA_DIR || path.resolve(process.cwd(), 'data');
export const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');
export const SHARED_DIR = path.join(DATA_DIR, 'shared');
fs.mkdirSync(WORKSPACES_DIR, { recursive: true });
fs.mkdirSync(SHARED_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'yangcloud.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

export const STATEMENT_CACHE_MAX = 256;
const statementCache = new Map<string, StatementSync>();
let cacheEnabled = false; let statementCacheHits = 0; let statementCacheMisses = 0;
function statement(sql: string): StatementSync {
  if (!cacheEnabled) return db.prepare(sql);
  const cached = statementCache.get(sql);
  if (cached) { statementCacheHits++; return cached; }
  statementCacheMisses++;
  const compiled = db.prepare(sql);
  if (statementCache.size >= STATEMENT_CACHE_MAX) statementCache.delete(statementCache.keys().next().value!);
  statementCache.set(sql, compiled);
  return compiled;
}
/** Prepared statements are bounded by SQL shape (never by user values) and reset when initDb completes migrations. */
export function statementCacheStats(): { enabled: boolean; size: number; max: number; hits: number; misses: number } {
  return { enabled: cacheEnabled, size: statementCache.size, max: STATEMENT_CACHE_MAX, hits: statementCacheHits, misses: statementCacheMisses };
}
export function all<T = any>(sql: string, ...params: any[]): T[] { return statement(sql).all(...params) as T[]; }
export function get<T = any>(sql: string, ...params: any[]): T | undefined { return statement(sql).get(...params) as T | undefined; }
export function run(sql: string, ...params: any[]): { changes: number; lastInsertRowid: number } {
  const r = statement(sql).run(...params) as any; return { changes: r.changes ?? 0, lastInsertRowid: Number(r.lastInsertRowid ?? 0) };
}
export function exec(sql: string): void { db.exec(sql); }
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export const DEFAULT_WORKSPACE = 'ws_local';

export function initDb(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL, system_prompt TEXT NOT NULL DEFAULT '', temperature REAL NOT NULL DEFAULT 0.7,
      color TEXT NOT NULL DEFAULT 'emerald', icon TEXT NOT NULL DEFAULT 'bot', skills TEXT NOT NULL DEFAULT '[]',
      version INTEGER NOT NULL DEFAULT 1, archived_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agent_versions (id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, version INTEGER NOT NULL, snapshot TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS environments (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT 'yangcloud-sandbox:latest', cpu REAL NOT NULL DEFAULT 1, memory_mb INTEGER NOT NULL DEFAULT 1536,
      network TEXT NOT NULL DEFAULT 'enabled', timeout_s INTEGER NOT NULL DEFAULT 120, is_default INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT, last_used_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', content TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS skill_versions (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, skill_id TEXT NOT NULL, version TEXT NOT NULL,
      name TEXT NOT NULL, description TEXT NOT NULL, directory TEXT NOT NULL, content TEXT NOT NULL,
      content_size INTEGER NOT NULL, content_sha256 TEXT NOT NULL, archive BLOB NOT NULL, created_at TEXT NOT NULL,
      UNIQUE(skill_id, version)
    );
    CREATE INDEX IF NOT EXISTS idx_skill_versions_skill ON skill_versions(skill_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS memory_stores (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, store_id TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS secrets (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, ciphertext TEXT NOT NULL, iv TEXT NOT NULL, tag TEXT NOT NULL,
      last4 TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, agent_id TEXT NOT NULL, environment_id TEXT,
      memory_store_id TEXT, title TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'idle',
      model TEXT, archived_at TEXT, metadata TEXT NOT NULL DEFAULT '{}', stop_reason TEXT,
      pinned_at TEXT, web_tools_enabled INTEGER NOT NULL DEFAULT 0, confirm_tool_calls INTEGER NOT NULL DEFAULT 0,
      total_credits REAL NOT NULL DEFAULT 0, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
      last_message_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_ws ON sessions(workspace_id, updated_at DESC);
    CREATE TABLE IF NOT EXISTS turns (
      id TEXT PRIMARY KEY, session_id TEXT NOT NULL, user_event_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0, error TEXT, cancel_requested INTEGER NOT NULL DEFAULT 0,
      answer_only INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, started_at TEXT, ended_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_turn ON turns(session_id) WHERE status IN ('queued','running');
    CREATE INDEX IF NOT EXISTS idx_turns_status ON turns(status, created_at);
    -- v4.93: ordered plain-text queue for busy turns. Each row is control metadata until the runner
    -- promotes the first item into an ordinary user.message + queued turn; never a second active turn.
    CREATE TABLE IF NOT EXISTS session_followups (
      id TEXT PRIMARY KEY, session_id TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL,
      queue_position INTEGER NOT NULL
    );
    -- v4.81: one manually generated context summary per session, always covering an id prefix of chat_messages.
    CREATE TABLE IF NOT EXISTS session_context_checkpoints (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, session_id TEXT NOT NULL UNIQUE, through_message_id INTEGER NOT NULL,
      covered_messages INTEGER NOT NULL, summary TEXT NOT NULL, model_key TEXT NOT NULL, model_name TEXT NOT NULL,
      credits REAL NOT NULL DEFAULT 0, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, workspace_id TEXT, session_id TEXT NOT NULL,
      turn_id TEXT, type TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id, seq);
    -- v4.22: a derived, rebuildable index of visible conversation text only.
    CREATE TABLE IF NOT EXISTS session_search_messages (
      event_seq INTEGER PRIMARY KEY, session_id TEXT NOT NULL, event_id TEXT NOT NULL, role TEXT NOT NULL,
      body TEXT NOT NULL, search_text TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_session_search_session ON session_search_messages(session_id, event_seq);
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, turn_id TEXT, role TEXT NOT NULL, content TEXT, content_parts TEXT, tool_calls TEXT, tool_call_id TEXT, name TEXT, source_event_id TEXT UNIQUE, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, id);
    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, sha256 TEXT NOT NULL, storage_key TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_attachments_workspace ON attachments(workspace_id, created_at);
    -- v2.9: metadata-only audit of interactive sandbox terminals. Keystrokes and output are never persisted here.
    CREATE TABLE IF NOT EXISTS terminal_sessions (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, session_id TEXT NOT NULL, user_id TEXT NOT NULL, auth_session_id TEXT NOT NULL,
      status TEXT NOT NULL, close_reason TEXT, cols INTEGER NOT NULL, rows INTEGER NOT NULL,
      bytes_in INTEGER NOT NULL DEFAULT 0, bytes_out INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL, connected_at TEXT, closed_at TEXT, workspace_synced INTEGER NOT NULL DEFAULT 0,
      error_code TEXT, error_message TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_terminal_sessions_session ON terminal_sessions(workspace_id, session_id, started_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_terminal_sessions_one_active ON terminal_sessions(session_id) WHERE status IN ('starting','active');
    CREATE TABLE IF NOT EXISTS usage_ledger (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, session_id TEXT, agent_id TEXT, turn_id TEXT, model_key TEXT NOT NULL,
      provider TEXT NOT NULL, model TEXT NOT NULL, request_id TEXT, input_tokens INTEGER NOT NULL DEFAULT 0,
      cached_input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, reasoning_tokens INTEGER NOT NULL DEFAULT 0,
      credits REAL NOT NULL DEFAULT 0, cost_usd REAL NOT NULL DEFAULT 0, latency_ms INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_usage_ws ON usage_ledger(workspace_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS deployments (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, agent_id TEXT NOT NULL, prompt TEXT NOT NULL DEFAULT '',
      interval_minutes INTEGER, enabled INTEGER NOT NULL DEFAULT 1, last_run_at TEXT, next_run_at TEXT,
      schedule_kind TEXT, schedule_time TEXT, schedule_days TEXT, schedule_timezone TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deployment_runs (id TEXT PRIMARY KEY, deployment_id TEXT NOT NULL, session_id TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS webhooks (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL, events TEXT NOT NULL DEFAULT '[]',
      enabled INTEGER NOT NULL DEFAULT 1, last_status INTEGER, last_delivery_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS webhook_deliveries (id TEXT PRIMARY KEY, webhook_id TEXT NOT NULL, event_type TEXT NOT NULL, status_code INTEGER, ok INTEGER NOT NULL, created_at TEXT NOT NULL, event_id TEXT, attempt INTEGER NOT NULL DEFAULT 1, duration_ms INTEGER, error TEXT);
    CREATE TABLE IF NOT EXISTS webhook_outbox (id TEXT PRIMARY KEY, webhook_id TEXT NOT NULL, workspace_id TEXT NOT NULL, event_type TEXT NOT NULL, resource_id TEXT NOT NULL, created_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3, next_attempt_at TEXT, status TEXT NOT NULL DEFAULT 'pending', last_status INTEGER, last_error TEXT, delivered_at TEXT, updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_webhook_outbox_due ON webhook_outbox(status, next_attempt_at);
    CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_hook ON webhook_deliveries(webhook_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, prefix TEXT NOT NULL,
      last4 TEXT NOT NULL, created_at TEXT NOT NULL, last_used_at TEXT, expires_at TEXT
    );
    CREATE TABLE IF NOT EXISTS model_status (model_key TEXT PRIMARY KEY, available INTEGER NOT NULL, status TEXT NOT NULL, message TEXT, checked_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (workspace_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (workspace_id, key));
    CREATE TABLE IF NOT EXISTS workspace_file_history (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, session_id TEXT NOT NULL, path TEXT NOT NULL,
      size INTEGER NOT NULL, sha256 TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL, mode INTEGER NOT NULL DEFAULT 420
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_file_history_session ON workspace_file_history(session_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS answer_bookmarks (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, session_id TEXT NOT NULL, event_id TEXT NOT NULL,
      created_at TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', note_updated_at TEXT,
      UNIQUE(workspace_id, session_id, event_id)
    );
    CREATE INDEX IF NOT EXISTS idx_answer_bookmarks_ws_created ON answer_bookmarks(workspace_id, created_at DESC);
  `);
  // Production identity tables. They deliberately live in the same SQLite database and
  // foreign keys so account provisioning and workspace data commit atomically.
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workspace_members (
      workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', created_at TEXT NOT NULL,
      PRIMARY KEY (workspace_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON workspace_members(user_id);
    CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, workspace_id TEXT NOT NULL,
      created_at TEXT NOT NULL, expires_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, revoked_at TEXT,
      user_agent TEXT, ip TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
    CREATE TABLE IF NOT EXISTS login_attempts (
      attempt_key TEXT PRIMARY KEY, failures INTEGER NOT NULL DEFAULT 0, locked_until TEXT, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workspace_invitations (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'member', note TEXT NOT NULL DEFAULT '', invited_by_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL, expires_at TEXT NOT NULL, accepted_at TEXT, accepted_by_user_id TEXT, revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_invitations_workspace ON workspace_invitations(workspace_id, created_at DESC);
  `);
  migrate();
  seed();
  materializeLegacySkills();
  ensureAgentVersions();
  backfillSessionSearchIndex();
}

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = all<{ name: string }>('PRAGMA table_info(' + table + ')');
  if (!cols.some(c => c.name === column)) db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + definition);
}

function migrate(): void {
  ensureColumn('chat_messages', 'content_parts', 'TEXT');
  ensureColumn('usage_ledger', 'category', "TEXT NOT NULL DEFAULT 'agent'");
  ensureColumn('environments', 'packages', "TEXT NOT NULL DEFAULT '{\"apt\":[],\"npm\":[],\"pip\":[]}'");
  ensureColumn('environments', 'setup_script', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('environments', 'startup_script', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('agents', 'tools', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('agents', 'mcp_servers', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('agents', 'metadata', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('agents', 'multiagent', 'TEXT');
  ensureColumn('agents', 'effort', 'TEXT');
  ensureColumn('agents', 'context_window', 'INTEGER');
  ensureColumn('sessions', 'agent_version', 'INTEGER');
  ensureColumn('sessions', 'deleted_at', 'TEXT');
  ensureColumn('sessions', 'disabled_tools', "TEXT NOT NULL DEFAULT '[]'");
  // v4.84: user-authored standing instructions for future turns (prompt guidance, never permissions).
  ensureColumn('sessions', 'user_instructions', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('sessions', 'budget', 'TEXT');
  ensureColumn('sessions', 'environment_variables', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('sessions', 'resources', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('sessions', 'vault_ids', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('sessions', 'agent_snapshot', 'TEXT');
  ensureColumn('sessions', 'active_seconds', 'INTEGER NOT NULL DEFAULT 0');
  // v2.7: non-null while the named sandbox volume is authoritative and has not been safely published
  // to the canonical host mirror. Cleared before a host-to-sandbox copy, set after that copy completes.
  ensureColumn('sessions', 'workspace_authoritative_at', 'TEXT');
  // v4.8: nullable lifecycle state for pre-existing rows. The startup sweep adopts live idle
  // containers; 'recycled' is set only after the container is removed, never for a marked volume.
  ensureColumn('sessions', 'sandbox_state', 'TEXT');
  ensureColumn('sessions', 'sandbox_idle_since', 'TEXT');
  ensureColumn('sessions', 'sandbox_recycled_at', 'TEXT');
  ensureColumn('sessions', 'sandbox_recycle_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('sessions', 'model_credits', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('sessions', 'sandbox_runtime_credits', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('sessions', 'tool_credits', "TEXT NOT NULL DEFAULT '{}'");
  // v4.39: NULL follows the Agent snapshot's response_mode; an explicit value overrides future turns only.
  ensureColumn('sessions', 'response_mode', 'TEXT');
  ensureColumn('sessions', 'model_override', 'TEXT');
  // v4.85: nullable per-session reasoning effort override; NULL follows the frozen Agent snapshot.
  ensureColumn('sessions', 'effort_override', 'TEXT');
  // v4.88: optional early message id excluded from future model input. Canonical history stays intact.
  ensureColumn('sessions', 'context_reset_through_message_id', 'INTEGER');
  // v4.62: explicit workspace pin marker, independent of the conversation's updated_at.
  ensureColumn('sessions', 'pinned_at', 'TEXT');
  // v4.67: explicit per-session opt-in to add WebSearch and WebFetch to future turns without editing the Agent.
  ensureColumn('sessions', 'web_tools_enabled', 'INTEGER NOT NULL DEFAULT 0');
  // v4.91: opt-in per-session confirmation before Bash, Write or Edit may run in a future turn.
  ensureColumn('sessions', 'confirm_tool_calls', 'INTEGER NOT NULL DEFAULT 0');
  // v4.82: NULL follows the server default; an explicit 1–64 applies to future ordinary turns only.
  ensureColumn('sessions', 'max_steps', 'INTEGER');
  // v4.97: NULL follows the server default; an explicit 1–100 caps executed tool calls in a future turn.
  ensureColumn('sessions', 'max_tool_calls', 'INTEGER');
  // v4.63: this turn may only close over existing results, with no tool definitions or retries that execute tools.
  ensureColumn('turns', 'answer_only', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('deployments', 'environment_id', 'TEXT');
  ensureColumn('deployments', 'agent_version', 'INTEGER');
  ensureColumn('deployments', 'description', "TEXT NOT NULL DEFAULT ''");
  // v4.64: explicit manual/interval/daily/weekly schedule. NULL schedule_kind on legacy rows means infer from interval_minutes.
  ensureColumn('deployments', 'schedule_kind', 'TEXT');
  ensureColumn('deployments', 'schedule_time', 'TEXT');
  ensureColumn('deployments', 'schedule_days', 'TEXT');
  ensureColumn('deployments', 'schedule_timezone', 'TEXT');
  ensureColumn('webhooks', 'secret', 'TEXT');
  ensureColumn('webhooks', 'last_error', 'TEXT');
  ensureColumn('webhooks', 'disabled_reason', 'TEXT');
  ensureColumn('webhook_deliveries', 'event_id', 'TEXT');
  ensureColumn('webhook_deliveries', 'attempt', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('webhook_deliveries', 'duration_ms', 'INTEGER');
  ensureColumn('webhook_deliveries', 'error', 'TEXT');
  ensureColumn('webhook_outbox', 'replay_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('webhook_outbox', 'last_replayed_at', 'TEXT');
  ensureColumn('api_keys', 'expires_at', 'TEXT');
  ensureColumn('skills', 'version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('skills', 'display_title', 'TEXT');
  ensureColumn('skills', 'source', "TEXT NOT NULL DEFAULT 'custom'");
  ensureColumn('skills', 'metadata', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('skills', 'latest_version', 'TEXT');
  ensureColumn('skills', 'package_name', 'TEXT');
  ensureColumn('memories', 'updated_at', 'TEXT');
  // v4.80: provenance for entries changed by the Agent through MemoryWrite.
  ensureColumn('memories', 'source', "TEXT NOT NULL DEFAULT 'manual'");
  ensureColumn('memories', 'source_session_id', 'TEXT');
  ensureColumn('memories', 'source_turn_id', 'TEXT');
  // v4.61: editable metadata beside a saved answer, never part of the canonical transcript.
  ensureColumn('answer_bookmarks', 'note', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('answer_bookmarks', 'note_updated_at', 'TEXT');
  migrateFollowupQueueShape();
}

/** v4.93: the v4.69 single-slot table had UNIQUE(session_id). Rebuild it once, in a transaction,
 * preserving its pending rows and assigning their original order. New databases already have the column. */
function migrateFollowupQueueShape(): void {
  const columns = all<{ name: string }>('PRAGMA table_info(session_followups)');
  if (!columns.some(c => c.name === 'queue_position')) {
    const before = Number((get<any>('SELECT COUNT(*) AS n FROM session_followups') || { n: 0 }).n);
    tx(() => {
      db.exec('CREATE TABLE session_followups_v493 (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL, queue_position INTEGER NOT NULL)');
      db.exec('INSERT INTO session_followups_v493 (id, session_id, text, created_at, queue_position) SELECT id, session_id, text, created_at, ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at ASC, rowid ASC) FROM session_followups');
      db.exec('DROP TABLE session_followups');
      db.exec('ALTER TABLE session_followups_v493 RENAME TO session_followups');
      const after = Number((get<any>('SELECT COUNT(*) AS n FROM session_followups') || { n: 0 }).n);
      if (after !== before) throw new Error('followup_queue_migration_count_mismatch');
    });
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_session_followups_order ON session_followups(session_id, queue_position)');
}

/** One-way migration of pre-versioning flat Skills into immutable, ZIP-backed snapshots. Idempotent. */
export function materializeLegacySkills(workspaceId?: string): void {
  const rows = workspaceId
    ? all<any>('SELECT * FROM skills WHERE workspace_id = ? AND latest_version IS NULL', workspaceId)
    : all<any>('SELECT * FROM skills WHERE latest_version IS NULL');
  let i = 0;
  for (const s of rows) {
    const pkg = legacySkillPackage(s);
    const version = (BigInt(Date.now()) * 1000n + BigInt(i++)).toString(); const ts = s.updated_at || s.created_at || now();
    if (!get('SELECT 1 AS x FROM skill_versions WHERE skill_id = ? AND version = ?', s.id, version)) {
      run('INSERT INTO skill_versions (id, workspace_id, skill_id, version, name, description, directory, content, content_size, content_sha256, archive, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        rid('skillver'), s.workspace_id, s.id, version, pkg.name, pkg.description, pkg.directory, pkg.manifest, pkg.contentSize, pkg.contentSha256, pkg.archive, ts);
    }
    run("UPDATE skills SET display_title = ?, source = COALESCE(source, 'custom'), metadata = COALESCE(metadata, '{}'), package_name = ?, latest_version = ?, name = ?, description = ?, content = ?, updated_at = ? WHERE id = ?",
      s.display_title || String(s.name || '').trim().slice(0, 255) || pkg.displayTitle, pkg.name, version, pkg.displayTitle || s.name, pkg.description, pkg.manifest, ts, s.id);
  }
}

export function ensureAgentVersions(): void {
  for (const a of all<any>('SELECT * FROM agents ORDER BY created_at ASC')) {
    if (!get('SELECT 1 AS x FROM agent_versions WHERE agent_id = ? AND version = ?', a.id, a.version)) {
      run('INSERT INTO agent_versions (id, agent_id, version, snapshot, created_at) VALUES (?, ?, ?, ?, ?)', 'agv_' + a.id.replace(/^.*_/, '') + '_' + a.version, a.id, a.version, JSON.stringify(a), a.updated_at || now());
    }
  }
}

/** Startup backfill for older databases and for rows whose live index write failed. */
function backfillSessionSearchIndex(): void {
  const pending = all<any>("SELECT e.seq, e.session_id, e.id, e.type, e.payload, e.created_at FROM events e LEFT JOIN session_search_messages m ON m.event_seq = e.seq WHERE m.event_seq IS NULL AND e.type IN ('user.message', 'agent.message') ORDER BY e.seq");
  if (!pending.length) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    const insert = db.prepare('INSERT OR REPLACE INTO session_search_messages (event_seq, session_id, event_id, role, body, search_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const row of pending) {
      const message = searchableMessageText(row.type, row.payload);
      if (!message) continue;
      insert.run(Number(row.seq), row.session_id, row.id, message.role, message.body, normalizeSearchText(message.body), row.created_at);
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

const DEFAULT_PROMPT = '你是 YangCloud 上的一名全能云端工程师。你可以使用 Bash、Read、Write、Edit、Glob、Grep 在隔离沙箱的 /workspace 中工作。\n\n工作原则：\n1. 先理解用户目标，必要时检查当前工作区。\n2. 主动完成实现，不要只给建议；用工具实际写入、运行并验证。\n3. 改动简洁、可靠，保留已有用户成果。\n4. 最终用中文清楚总结产物、验证结果与下一步。\n5. 不要伪造工具执行结果。';

export function seed(): void {
  const ts = now();
  if (!get('SELECT 1 AS x FROM workspaces WHERE id = ?', DEFAULT_WORKSPACE)) {
    run('INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)', DEFAULT_WORKSPACE, '个人工作区', 'local', ts);
  }
  if (!get('SELECT 1 AS x FROM environments WHERE workspace_id = ?', DEFAULT_WORKSPACE)) {
    run(`INSERT INTO environments (id, workspace_id, name, description, image, cpu, memory_mb, network, timeout_s, is_default, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`, 'env_general', DEFAULT_WORKSPACE, '通用开发环境', 'Node.js 22 · Python 3 · Git · curl · ripgrep。适合绝大多数软件工程任务。', 'yangcloud-sandbox:latest', 1, 1536, 'enabled', 120, ts, ts);
    run(`INSERT INTO environments (id, workspace_id, name, description, image, cpu, memory_mb, network, timeout_s, is_default, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`, 'env_fast', DEFAULT_WORKSPACE, '轻量分析环境', '更少的资源占用，适合数据整理、文本处理与快速脚本。', 'yangcloud-sandbox:latest', 0.5, 768, 'enabled', 90, ts, ts);
  }
  if (!get('SELECT 1 AS x FROM agents WHERE workspace_id = ?', DEFAULT_WORKSPACE)) {
    run(`INSERT INTO agents (id, workspace_id, name, description, model, system_prompt, temperature, color, icon, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`, 'agt_fullstack', DEFAULT_WORKSPACE, '全栈工程师', '从零搭建、修改并验证你的产品与代码。', 'opencode-go:deepseek-v4.1-flash', DEFAULT_PROMPT, 0.7, 'emerald', 'code', ts, ts);
    run(`INSERT INTO agents (id, workspace_id, name, description, model, system_prompt, temperature, color, icon, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`, 'agt_researcher', DEFAULT_WORKSPACE, '产品研究员', '把模糊的问题变成有证据、有结论的研究报告。', 'opencode-go:qwen3.8-max', DEFAULT_PROMPT + '\n\n你擅长拆解问题、组织资料、识别不确定性，并用清晰的结构交付可直接使用的文档。', 0.6, 'violet', 'search', ts, ts);
  }
  if (!get('SELECT 1 AS x FROM skills WHERE workspace_id = ?', DEFAULT_WORKSPACE)) {
    run('INSERT INTO skills (id, workspace_id, name, description, content, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)', 'skl_review', DEFAULT_WORKSPACE, '代码评审清单', '在交付前检查可维护性、边界与测试。', '交付代码前执行一轮评审：\n- 是否覆盖正常路径与边界条件？\n- 错误是否被妥善处理，不会静默失败？\n- 命名与结构是否足够清晰？\n- 是否运行了能得到真实反馈的验证？\n把发现的问题修正后再给用户总结。', ts, ts);
    run('INSERT INTO skills (id, workspace_id, name, description, content, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)', 'skl_report', DEFAULT_WORKSPACE, '结构化写作', '让报告结论先行、层次分明。', '写报告时先给出一句话结论，再给关键证据。使用小标题组织内容，明确区分事实、假设与建议。避免空话。', ts, ts);
  }
  if (!get('SELECT 1 AS x FROM memory_stores WHERE workspace_id = ?', DEFAULT_WORKSPACE)) {
    run('INSERT INTO memory_stores (id, workspace_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', 'mem_default', DEFAULT_WORKSPACE, '个人偏好', '跨会话记住你的协作习惯。', ts, ts);
    run('INSERT INTO memories (id, store_id, content, created_at) VALUES (?, ?, ?, ?)', 'mry_language', 'mem_default', '默认用简体中文沟通；交付代码时附带简短的运行方式。', ts);
    run('INSERT INTO memories (id, store_id, content, created_at) VALUES (?, ?, ?, ?)', 'mry_verify', 'mem_default', '声称完成之前，先用真实运行或测试验证关键路径。', ts);
  }
  if (!get('SELECT 1 AS x FROM settings WHERE workspace_id = ? AND key = ?', DEFAULT_WORKSPACE, 'seeded_at')) {
    run('INSERT INTO settings (workspace_id, key, value) VALUES (?, ?, ?)', DEFAULT_WORKSPACE, 'seeded_at', ts);
  }
  // Enable after every migration/seed; any statement compiled earlier from old DDL is discarded.
  statementCache.clear(); statementCacheHits = 0; statementCacheMisses = 0; cacheEnabled = true;
}

export function workspace(id: string = DEFAULT_WORKSPACE): any { return get('SELECT * FROM workspaces WHERE id = ?', id); }
export function listEnvironments(): any[] { return all('SELECT * FROM environments WHERE workspace_id = ? AND archived_at IS NULL ORDER BY is_default DESC, created_at ASC', currentWorkspaceId()); }
export function getAgent(id: string): any { const a = get('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', id, currentWorkspaceId()); return a ? hydrateAgent(a) : undefined; }
export function hydrateAgent(a: any): any { return { ...a, skills: parseJson(a.skills, []) }; }
export function listAgents(): any[] { return all('SELECT * FROM agents WHERE workspace_id = ? AND archived_at IS NULL ORDER BY updated_at DESC', currentWorkspaceId()).map(hydrateAgent); }

/**
 * Provision an independent tenant. Called after a successful self-service registration.
 * The caller owns the transaction; every id is globally unique so that IDs can never be
 * reused across tenants. Production deployments can extend this with invitations/SSO.
 */
export function provisionWorkspace(name: string): string {
  const id = rid('ws'); const ts = now(); const slug = 'w_' + id.slice(3, 15);
  const cleanName = String(name || '我的工作区').trim().slice(0, 80) || '我的工作区';
  run('INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)', id, cleanName, slug, ts);
  const general = rid('env'), fast = rid('env');
  run(`INSERT INTO environments (id, workspace_id, name, description, image, cpu, memory_mb, network, timeout_s, is_default, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`, general, id, '通用开发环境', 'Node.js 22 · Python 3 · Git · curl · ripgrep。适合绝大多数软件工程任务。', 'yangcloud-sandbox:latest', 1, 1536, 'enabled', 120, ts, ts);
  run(`INSERT INTO environments (id, workspace_id, name, description, image, cpu, memory_mb, network, timeout_s, is_default, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`, fast, id, '轻量分析环境', '更少的资源占用，适合数据整理、文本处理与快速脚本。', 'yangcloud-sandbox:latest', 0.5, 768, 'enabled', 90, ts, ts);
  const fullstack = rid('agt'), researcher = rid('agt');
  run(`INSERT INTO agents (id, workspace_id, name, description, model, system_prompt, temperature, color, icon, version, created_at, updated_at, tools)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, '[]')`, fullstack, id, '全栈工程师', '从零搭建、修改并验证你的产品与代码。', 'opencode-go:deepseek-v4.1-flash', DEFAULT_PROMPT, 0.7, 'emerald', 'code', ts, ts);
  run(`INSERT INTO agents (id, workspace_id, name, description, model, system_prompt, temperature, color, icon, version, created_at, updated_at, tools)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, '[]')`, researcher, id, '产品研究员', '把模糊的问题变成有证据、有结论的研究报告。', 'opencode-go:qwen3.8-max', DEFAULT_PROMPT + '\n\n你擅长拆解问题、组织资料、识别不确定性，并用清晰的结构交付可直接使用的文档。', 0.6, 'violet', 'search', ts, ts);
  for (const a of [get<any>('SELECT * FROM agents WHERE id = ?', fullstack), get<any>('SELECT * FROM agents WHERE id = ?', researcher)]) {
    run('INSERT INTO agent_versions (id, agent_id, version, snapshot, created_at) VALUES (?, ?, 1, ?, ?)', rid('agv'), a.id, JSON.stringify(a), ts);
  }
  run('INSERT INTO skills (id, workspace_id, name, description, content, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)', rid('skl'), id, '代码评审清单', '在交付前检查可维护性、边界与测试。', '交付代码前执行一轮评审：\n- 是否覆盖正常路径与边界条件？\n- 错误是否被妥善处理，不会静默失败？\n- 命名与结构是否足够清晰？\n- 是否运行了能得到真实反馈的验证？\n把发现的问题修正后再给用户总结。', ts, ts);
  run('INSERT INTO skills (id, workspace_id, name, description, content, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)', rid('skl'), id, '结构化写作', '让报告结论先行、层次分明。', '写报告时先给出一句话结论，再给关键证据。使用小标题组织内容，明确区分事实、假设与建议。避免空话。', ts, ts);
  materializeLegacySkills(id);
  const store = rid('memstore'), m1 = rid('mem'), m2 = rid('mem');
  run('INSERT INTO memory_stores (id, workspace_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', store, id, '个人偏好', '跨会话记住你的协作习惯。', ts, ts);
  run('INSERT INTO memories (id, store_id, content, created_at) VALUES (?, ?, ?, ?)', m1, store, '默认用简体中文沟通；交付代码时附带简短的运行方式。', ts);
  run('INSERT INTO memories (id, store_id, content, created_at) VALUES (?, ?, ?, ?)', m2, store, '声称完成之前，先用真实运行或测试验证关键路径。', ts);
  run('INSERT INTO settings (workspace_id, key, value) VALUES (?, ?, ?)', id, 'seeded_at', ts);
  return id;
}
