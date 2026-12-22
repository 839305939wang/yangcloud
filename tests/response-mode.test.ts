import { responseModeFromMetadata, responseModeOverride, effectiveResponseMode, type AgentResponseMode } from '../server/src/agent-response-mode.ts';
import { responseModeFromMetadata as uiMode, metadataForResponseMode as uiMetadata } from '../web/src/features/agent-editor/responseMode.ts';

let passed = 0; let failed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n    ' + String(e?.stack || e)); } }
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }

console.log('YangCloud response-mode metadata checks');
check('missing, legacy, malformed and unrecognized metadata keep original execution behavior', () => {
  for (const value of [undefined, null, '', 'consult', [], {}, { response_mode: 'execute' }, { response_mode: 'CONSULT' }, { response_mode: 'research' }, { response_mode: true }]) eq(responseModeFromMetadata(value), 'execute', 'safe default for ' + JSON.stringify(value));
  eq(responseModeFromMetadata({ response_mode: 'consult' }), 'consult', 'exact consult value selects consultation');
  eq(responseModeFromMetadata({ template_id: 'tpl_research_brief', response_mode: 'consult', future: { x: 1 } }), 'consult', 'other metadata does not interfere');
  eq(responseModeFromMetadata({ response_mode: 'direct' }), 'direct', 'exact direct value selects strict no-tool mode');
  eq(responseModeFromMetadata({ template_id: 'tpl_support_kb', response_mode: 'direct' }), 'direct', 'direct mode preserves unrelated metadata context');
});
check('saving a mode preserves unrelated metadata and never mutates the loaded object', () => {
  const before = { template_id: 'tpl_project_pilot', nested: { keep: true }, response_mode: 'consult' as const }; const snapshot = JSON.stringify(before);
  eq(JSON.stringify(uiMetadata(before, 'execute')), JSON.stringify({ template_id: 'tpl_project_pilot', nested: { keep: true }, response_mode: 'execute' }), 'only reserved field changes');
  eq(JSON.stringify(before), snapshot, 'input is not mutated');
  eq(JSON.stringify(uiMetadata(undefined, 'consult')), JSON.stringify({ response_mode: 'consult' }), 'new metadata is minimal');
  eq(JSON.stringify(uiMetadata('not-an-object', 'execute')), JSON.stringify({ response_mode: 'execute' }), 'malformed legacy metadata becomes a safe object');
  const templateOnly = { template_id: 'tpl_incident_postmortem' }; eq(JSON.stringify(uiMetadata(templateOnly, 'consult')), JSON.stringify({ template_id: 'tpl_incident_postmortem', response_mode: 'consult' }), 'template associations survive a mode save');
});
check('browser editor and host runner interpret the same metadata shape', () => {
  const samples = [undefined, null, [], 'consult', {}, { response_mode: 'consult' }, { response_mode: 'execute' }, { response_mode: 'direct' }, { template_id: 'tpl_support_kb', response_mode: 'consult' }, { template_id: 'tpl_support_kb', response_mode: 'direct' }];
  for (const sample of samples) eq(uiMode(sample), responseModeFromMetadata(sample), 'runtime/UI parity for ' + JSON.stringify(sample));
  const m: AgentResponseMode = 'consult'; eq(JSON.stringify(uiMetadata({ template_id: 'tpl_x', nested: { a: 1 } }, m)), JSON.stringify({ template_id: 'tpl_x', nested: { a: 1 }, response_mode: 'consult' }), 'editor merge keeps template and future metadata');
  const d: AgentResponseMode = 'direct'; eq(JSON.stringify(uiMetadata({ template_id: 'tpl_x', nested: { a: 1 }, response_mode: 'consult' }, d)), JSON.stringify({ template_id: 'tpl_x', nested: { a: 1 }, response_mode: 'direct' }), 'editor can save direct while preserving unrelated metadata');
});
check('session override resolves independently of the Agent snapshot; null restores inheritance', () => {
  eq(effectiveResponseMode({ response_mode: 'consult' }, null), 'consult', 'missing override follows consult Agent');
  eq(effectiveResponseMode({ response_mode: 'execute' }, undefined), 'execute', 'missing override follows execute Agent');
  eq(effectiveResponseMode({ response_mode: 'consult' }, 'execute'), 'execute', 'session can override consult Agent down to execute');
  eq(effectiveResponseMode({ response_mode: 'execute' }, 'consult'), 'consult', 'session can opt into consult without editing Agent');
  eq(effectiveResponseMode({ response_mode: 'consult' }, 'bogus'), 'consult', 'malformed override is ignored and inherits Agent');
  eq(effectiveResponseMode(undefined, 'consult'), 'consult', 'override works with missing Agent metadata');
  eq(effectiveResponseMode({ response_mode: 'consult' }, ''), 'consult', 'empty override is not a mode');
  eq(responseModeOverride('consult'), 'consult', 'consult is an override'); eq(responseModeOverride('execute'), 'execute', 'execute is an override'); eq(responseModeOverride('direct'), 'direct', 'direct is an override');
  for (const value of [null, undefined, '', 'Consult', true, {}, []]) eq(responseModeOverride(value), null, 'not an override: ' + JSON.stringify(value));
  eq(effectiveResponseMode({ response_mode: 'consult' }, 'direct'), 'direct', 'session direct overrides soft consultation'); eq(effectiveResponseMode({ response_mode: 'direct' }, null), 'direct', 'direct can be an Agent default'); eq(effectiveResponseMode({ response_mode: 'direct' }, 'consult'), 'consult', 'direct Agent can be lightly consulted per session'); eq(effectiveResponseMode(undefined, 'direct'), 'direct', 'direct override works without Agent metadata'); eq(effectiveResponseMode({ response_mode: 'execute' }, 'Direct'), 'execute', 'only exact direct is a stored mode');
});
console.log('\nResponse mode: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
