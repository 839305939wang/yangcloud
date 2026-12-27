export type Provider = { id: string; name: string; configured: boolean; status: string; api_base: string; description: string };
export type Viewer = { id: string; username: string; displayName: string; role?: string };
export type AuthWorkspace = { id: string; name: string; role: string };
export type AuthSessionRow = { id: string; workspace_id: string; workspace_name: string; workspace_role: string; created_at: string; last_seen_at: string; expires_at: string; user_agent: string; ip: string | null; current: boolean };
export type AuthSessionsResponse = PageResponse<AuthSessionRow> & { current_session_id: string };
export type AuthSessionRevokeResult = { revoked: boolean; revoked_sessions: number; closed_terminals: number; current_session_id?: string; session_id?: string };
export type AuthPasswordChangeResult = { password_changed: boolean; rotated: boolean; revoked_sessions: number; closed_terminals: number };
export type AuthStatus = {
  setupRequired: boolean; authenticated: boolean; registrationEnabled: boolean;
  user?: { id: string; username: string; displayName: string };
  workspace?: { id: string; name: string };
  workspaces?: AuthWorkspace[];
};

export type ModelInfo = {
  model_key: string; provider: string; provider_name: string; id: string; name: string; canonical_id?: string;
  type: string; description?: string; family?: string; context_window?: number; max_output?: number;
  modalities?: any; tools?: boolean; reasoning?: boolean; effort?: string[]; structured_output?: boolean;
  recommended_api?: string; availability: 'available' | 'policy_restricted' | 'unknown' | string;
  availability_detail?: string | null; pricing_estimated?: boolean;
  pricing?: { input_per_m?: number; cached_input_per_m?: number; output_per_m?: number; currency?: string } | null;
  release_date?: string; featured?: boolean;
};

export type Agent = {
  id: string; type: string; name: string; description: string; model: string; system: string;
  tools: any[]; mcp_servers: any[]; skills: any[]; metadata?: any; multiagent?: any;
  version: number; archived_at: string | null; created_at: string; updated_at: string;
  effort?: string | null; context_window?: number | null;
  _ui: { color?: string; icon?: string; temperature?: number; model_name?: string; provider?: string; provider_name?: string; availability?: string };
};

export type AgentVersion = { id: string; type?: string; agent_id: string; version: number; created_at: string; agent: Record<string, any> | null };

export type Environment = {
  id: string; type: string; name: string; description: string; image: string; cpu: number; memory_mb: number;
  network: 'enabled' | 'disabled' | string; timeout_s: number; is_default: boolean; archived_at: string | null;
  last_used_at: string | null; created_at: string; updated_at: string;
  config: { type: 'cloud'; packages: { type: 'packages'; apt: string[]; npm: string[]; pip: string[]; cargo: string[]; gem: string[]; go: string[] }; setup_script: string; startup_script: string };
};

export type Skill = { id: string; type: string; display_title: string; package_name?: string; source?: string; latest_version: string | null; metadata?: Record<string, any>; name: string; description: string; content: string; enabled: boolean; version: string | null; created_at: string; updated_at: string };
export type SkillVersion = { id: string; type: 'skill_version'; skill_id: string; version: string; name: string; description: string; directory: string; content_size: number; content_sha256: string; status: string; created_at: string; updated_at: string };
export type SkillRestoreResult = { data: Skill; version: SkillVersion; restored_from: string };
export type MemoryEntry = { id: string; content: string; created_at: string; updated_at: string; source?: 'agent' | 'manual'; source_session_id?: string | null; source_turn_id?: string | null };
export type MemoryStore = { id: string; type: string; name: string; description: string; entries_count: number; entries: MemoryEntry[]; created_at: string; updated_at: string };

export type SessionUsage = { model_credits: number; sandbox_runtime_credits: number; tool_credits: any; total_credits: number };
export type SessionSearchSnippet = { event_id: string; role: 'user' | 'assistant'; created_at: string; excerpt: string; highlight_start: number; highlight_end: number };
export type SessionSearchMatches = { total: number; items: SessionSearchSnippet[] };
export type SandboxLifecycle = { state: 'running' | 'recycled' | 'not_started' | 'archived' | 'deleted' | string; idle_since: string | null; idle_deadline: string | null; idle_ttl_ms: number; recycled_at: string | null; recycle_count: number };
export type QueuedFollowup = { id: string; text: string; characters: number; created_at: string };
export type ContextCheckpoint = { id: string; summary: string; covered_messages: number; through_message_id: number; model_key: string; model_name: string; credits: number; input_tokens: number; output_tokens: number; created_at: string };
export type SessionContextUsage = { input_tokens: number; output_tokens: number; used_tokens: number; context_window: number; used_percent: number; model_key: string; recorded_at: string };
export type ContextReset = { through_message_id: number; covered_messages: number };
export type ContextCheckpointView = { checkpoint: ContextCheckpoint | null; context_reset?: ContextReset | null; total_messages: number; messages_since_checkpoint: number; context_usage?: SessionContextUsage | null };
export type Session = {
  id: string; type: string; title: string; status: 'idle' | 'running' | 'rescheduling' | 'terminated' | string;
  agent: any; environment_id: string | null; memory_store_id?: string | null; metadata?: any; resources?: any[];
  /** Effective posture for the next turn: per-session override or the Agent snapshot default. */
  response_mode: 'execute' | 'consult' | 'direct';
  /** Logical model steps allowed per ordinary turn (1..64): a per-session override or the server default. */
  max_steps?: number; max_steps_source?: 'session' | 'server'; default_max_steps?: number;
  /** Logical tool executions allowed per ordinary turn (1..100): a per-session override or the server default. Read-only cache reuse is free. */
  max_tool_calls?: number; max_tool_calls_source?: 'session' | 'server'; default_max_tool_calls?: number;
  /** Effective model for the next turn; model_source tells whether it came from this session or the frozen Agent snapshot. */
  model?: string; model_source?: 'agent' | 'session';
  /** v4.85: effective reasoning effort forwarded to the provider, and where that choice came from. */
  reasoning_effort?: string | null; reasoning_effort_source?: 'session' | 'agent' | 'default'; reasoning_efforts?: string[];
  stats: { active_seconds: number; duration_seconds: number }; usage: SessionUsage;
  stop_reason?: any; budget?: { type: 'limit'; max_credit_cost: string | number } | null;
  archived_at: string | null; pinned_at?: string | null; created_at: string; updated_at: string; last_message_at?: string | null;
  /** This session adds WebSearch/WebFetch to future turns without editing its frozen Agent tools. */
  web_tools_enabled?: boolean;
  /** v4.91: pause supported Bash/Write/Edit calls until this session's user decides. */
  confirm_tool_calls?: boolean;
  /** v4.83: selected Agent-snapshot base tools omitted from this session's future turns. [] follows the snapshot. */
  disabled_tools?: string[];
  /** v4.84: user-authored guidance sent to future model turns; stored server-side for this session. */
  user_instructions?: string;
  /** Waiting plain-text next message while a turn is busy; promoted only after that turn settles. */
  queued_followup?: QueuedFollowup | null;
  /** v4.93: all pending plain-text messages in FIFO order; queued_followup remains the first item. */
  queued_followups?: QueuedFollowup[];
  sandbox?: SandboxLifecycle;
  input_tokens?: number; output_tokens?: number;
  matches?: SessionSearchMatches;
  _ui?: { model_key?: string; model_name?: string; provider_name?: string; color?: string; icon?: string; agent_name?: string; active_seconds_raw?: number };
};

export type Boot = {
  workspace: { id: string; name: string; slug: string; created_at: string };
  viewer?: Viewer | null;
  agents: Agent[]; environments: Environment[]; skills: Skill[]; memory_stores: MemoryStore[];
  models: ModelInfo[]; models_meta: { refreshed_at: number; live: boolean; note: string }; providers: Provider[];
  recent_sessions: Partial<Session>[]; counts: { agents: number; sessions: number; running: number }; generated_at: string;
};

export type DeploymentSchedule = { type: 'manual' } | { type: 'interval'; interval_minutes: number } | { type: 'daily'; time: string; time_zone: string } | { type: 'weekly'; days: number[]; time: string; time_zone: string };
export type Deployment = {
  id: string; type: string; name: string; description: string; agent_id: string; agent_name: string;
  environment_id: string | null; prompt: string; interval_minutes: number | null; schedule: DeploymentSchedule; enabled: boolean;
  last_run_at: string | null; next_run_at: string | null; created_at: string; updated_at: string;
};
export type DeploymentRun = { id: string; deployment_id: string; session_id: string | null; status: string; created_at: string };
export type ApiKeyRow = { id: string; name: string; prefix: string; last4: string; created_at: string; last_used_at: string | null; expires_at: string | null };
export type WebhookDelivery = { id: string; webhook_id: string; event_type: string; event_id: string; attempt: number; status_code: number | null; ok: boolean; duration_ms: number | null; error: string | null; created_at: string };
export type WebhookRow = { id: string; name: string; url: string; events: string[]; enabled: boolean; last_status?: number | null; last_delivery_at?: string | null; last_error?: string | null; disabled_reason?: string | null; pending_deliveries?: number; failed_outbox?: number; deliveries_total?: number; deliveries?: WebhookDelivery[]; created_at?: string; updated_at?: string; secret?: string };
export type WebhookOutboxRow = { id: string; webhook_id: string; event_type: string; resource_id: string; created_at: string; attempts: number; max_attempts: number; next_attempt_at: string | null; status: 'pending' | 'delivered' | 'failed' | string; last_status: number | null; last_error: string | null; delivered_at: string | null; updated_at: string; replay_count: number; last_replayed_at: string | null };
export type WebhookReplayResult = { replayed: boolean; outbox: WebhookOutboxRow };
export type FileEntry = { session_id: string; session_title?: string; path: string; name?: string; size: number; updated_at: string; ext?: string; kind?: 'file' | 'directory' | string };
export type UsageRow = { id: string; session_id: string | null; session_title?: string; category?: string; model_key: string; model_name?: string; provider?: string; input_tokens: number; cached_input_tokens?: number; output_tokens: number; reasoning_tokens?: number; credits: number; cost_usd: number; latency_ms?: number; created_at: string };
export type UsageCategory = { category: string; calls: number; credits: number; cost_usd: number; input_tokens: number; output_tokens: number };
export type UsageData = { calls: number; input_tokens: number; cached_input_tokens: number; output_tokens: number; reasoning_tokens: number; credits: number; cost_usd: number; by_day: { day: string; calls: number; credits: number; input_tokens: number; output_tokens: number }[]; by_model: { model_key: string; provider: string; calls: number; credits: number; input_tokens: number; output_tokens: number; cost_usd: number }[]; by_category: UsageCategory[]; ledger: UsageRow[] };

export type ScenarioTemplate = {
  id: string; name: string; tagline: string; description: string; category: string; category_label: string;
  icon: string; color: string; featured: boolean; model: string; effort: string | null; tools: string[];
  skills: string[]; system_prompt: string; starter_prompt: string; workflow: string[]; deliverables: string[];
  guardrails: string[]; time_hint: string; version: number; order: number;
};

export type ApiEvent = { id: string; type: string; processed_at?: string; [k: string]: any };
export type PageInfo = { page: number; page_size: number; total: number; total_pages: number; has_previous: boolean; has_next: boolean; complete?: boolean };
export type PageResponse<T> = { data: T[]; pagination: PageInfo };

export type WorkspaceRole = 'owner' | 'member';
export type WorkspaceMember = { user_id: string; username: string; display_name: string; role: WorkspaceRole; created_at: string; is_self: boolean };
export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
export type WorkspaceInvitation = {
  id: string; role: WorkspaceRole; note: string; status: InvitationStatus; created_at: string; expires_at: string;
  accepted_at: string | null; revoked_at: string | null;
  workspace: { id: string; name: string };
  invited_by: { id: string; username: string; displayName: string };
  accepted_by: { id: string; username: string; displayName: string } | null;
};
export type InvitationCreateResult = { invitation: WorkspaceInvitation; token: string; expires_at: string };
export type InvitationAcceptResult = AuthStatus & { invitation: { accepted: true; already_member: boolean; workspace_id: string; role: WorkspaceRole } };
export type MemberRemovalResult = { removed: true; user_id: string; revoked_sessions: number; closed_terminals: number; created_workspace: boolean };
export type LeaveWorkspaceResult = AuthStatus & { left: true; created_workspace: boolean; closed_terminals: number };
