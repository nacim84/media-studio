import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  agentResponseLanguageInstruction,
  normalizeAgentResponseLanguage,
} from '../shared/agent-response-language.ts';
import { ProviderService } from '../server/providers/store.ts';
import { appendAgentResponseLanguage } from '../server/agents/turn-context.ts';

test('agent response-language prompt instructions cover French and English', () => {
  assert.match(agentResponseLanguageInstruction('fr'), /answer the user in French/);
  assert.match(agentResponseLanguageInstruction('en'), /answer the user in English/);
  assert.equal(normalizeAgentResponseLanguage('en'), 'en');
  assert.equal(normalizeAgentResponseLanguage('unknown'), 'fr');
  assert.match(appendAgentResponseLanguage('System prompt', 'fr'), /Required conversation language: answer the user in French/);
});

test('agent response language defaults to French and persists as a profile setting', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'opentv-agent-response-language-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const configPath = path.join(dir, 'config.json');
  const first = new ProviderService(configPath);

  assert.equal((await first.getUserSettings()).agentResponseLanguage, 'fr');
  await first.updateUserSettings({ agentResponseLanguage: 'en' });

  const relaunched = new ProviderService(configPath);
  assert.equal((await relaunched.getUserSettings()).agentResponseLanguage, 'en');
  await relaunched.updateUserSettings({ agentResponseLanguage: 'invalid' as never });
  assert.equal((await relaunched.getUserSettings()).agentResponseLanguage, 'en');
});
