import assert from 'node:assert/strict';
import { sessionModelKey, sessionModelSource, usableChatModel } from '../server/src/session-model.ts';

assert.equal(sessionModelKey('deepseek:deepseek-flash', ' opencode-go:deepseek-v4.1-flash '), 'opencode-go:deepseek-v4.1-flash');
assert.equal(sessionModelKey(' deepseek:deepseek-flash ', null), 'deepseek:deepseek-flash');
assert.equal(sessionModelKey('deepseek:deepseek-flash', ''), 'deepseek:deepseek-flash');
assert.equal(sessionModelKey('deepseek:deepseek-flash', '  '), 'deepseek:deepseek-flash');
assert.equal(sessionModelKey('deepseek:deepseek-flash', 42), 'deepseek:deepseek-flash');
assert.equal(sessionModelKey(null, 'opencode-go:deepseek-v4.1-flash'), 'opencode-go:deepseek-v4.1-flash');
assert.equal(sessionModelKey(null, null), '');
assert.equal(sessionModelSource('opencode-go:deepseek-v4.1-flash'), 'session');
assert.equal(sessionModelSource(null), 'agent'); assert.equal(sessionModelSource('  '), 'agent');
assert.equal(usableChatModel(undefined), false);
assert.equal(usableChatModel({ model_key: 'm', type: 'chat', availability: 'available' } as any), true);
assert.equal(usableChatModel({ model_key: 'm', type: 'chat', availability: 'policy_restricted' } as any), false);
assert.equal(usableChatModel({ model_key: 'm', type: 'embedding', availability: 'available' } as any), false);
console.log('Session model override checks passed');
