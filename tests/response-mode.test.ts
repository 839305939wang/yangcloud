import { responseModeFromMetadata, type AgentResponseMode } from '../server/src/agent-response-mode.ts';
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
  const samples = [undefined, null, [], 'consult', {}, { response_mode: 'consult' }, { response_mode: 'execute' }, { template_id: 'tpl_support_kb', response_mode: 'consult' }];
  for (const sample of samples) eq(uiMode(sample), responseModeFromMetadata(sample), 'runtime/UI parity for ' + JSON.stringify(sample));
  const m: AgentResponseMode = 'consult'; eq(JSON.stringify(uiMetadata({ template_id: 'tpl_x', nested: { a: 1 } }, m)), JSON.stringify({ template_id: 'tpl_x', nested: { a: 1 }, response_mode: 'consult' }), 'editor merge keeps template and future metadata');
});
console.log('\nResponse mode: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
