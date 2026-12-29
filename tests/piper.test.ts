import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ProviderService } from '../server/providers/store.ts';
import { extFromMime } from '../server/workflows/video-output.ts';
import { VALID_WAV_BUFFER } from './fixtures/media.ts';

const baseUrl = 'http://opentv-piper:8000/v1';
const request = { providerId: 'piper', model: 'local:piper', prompt: 'Élodie arrive à 15 heures.' };

test('Piper sends one keyless local WAV request and never retries on a paid channel', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'opentv-piper-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const service = new ProviderService(path.join(root, 'config.json'));
  const posts: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'local:piper', modality: 'audio', protocol: 'openai-speech' }] });
    posts.push(url);
    assert.equal(new Headers(init.headers).has('Authorization'), false);
    assert.equal(init.redirect, 'error');
    assert.deepEqual(JSON.parse(String(init.body)), { model: request.model, input: request.prompt, voice: 'siwis', response_format: 'wav' });
    if (posts.length > 1) return new Response(null, { status: 503 });
    return new Response(new Uint8Array(VALID_WAV_BUFFER), { headers: { 'Content-Type': 'audio/wav' } });
  });
  await service.upsertProvider({ id: 'opendesign-account', enabled: false });
  await service.upsertProvider({ id: 'other', baseUrl: 'https://speech.example/v1', apiKey: 'fixture' });
  await service.upsertProvider({ id: 'piper', baseUrl });
  const result = await service.generateAudio(request);
  assert.equal(result.voiceId, 'siwis');
  assert.equal(result.estimatedCostUsd, 0);
  assert.equal(extFromMime(result.outputs[0].mimeType, '.mp3'), '.wav');
  await assert.rejects(service.generateAudio({ ...request, prompt: 'x'.repeat(321) }));
  await assert.rejects(service.generateAudio({ ...request, voice: 'alloy' }));
  await assert.rejects(service.generateAudio({ ...request, providerId: 'other' }));
  assert.deepEqual(posts, [baseUrl + '/audio/speech']);
  await assert.rejects(service.generateAudio(request), /503/);
  assert.deepEqual(posts, [baseUrl + '/audio/speech', baseUrl + '/audio/speech']);
});
