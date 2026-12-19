import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateCompatibleSpeech, listCompatibleModels } from '../server/providers/compatible.ts';
import { speechVoiceState } from '../shared/model-capabilities.ts';

test('Bifrost ElevenLabs models are listed as TTS and require a selectable voice ID', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    data: [
      { id: 'elevenlabs/eleven_multilingual_v2' },
      { id: 'elevenlabs/eleven_v4_turbo' },
      { id: 'elevenlabs/eleven_text_to_sound_v2' },
      { id: 'elevenlabs/scribe_v2' },
    ],
  }));

  const models = await listCompatibleModels({
    providerId: 'bifrost-test',
    baseUrl: 'http://bifrost:8080/v1',
    forceRefresh: true,
  });

  const multilingual = models.find(model => model.id === 'elevenlabs/eleven_multilingual_v2');
  assert.equal(multilingual?.modality, 'audio');
  assert.equal(multilingual?.available, undefined);
  assert.ok(multilingual?.categories.includes('TEXT-TO-SPEECH'));
  assert.equal(multilingual?.capabilities?.voiceRequired, true);
  assert.equal(multilingual?.capabilities?.acceptsVoiceId, true);
  assert.equal(speechVoiceState(multilingual, {}).acceptsVoiceId, true);
  assert.equal(speechVoiceState(multilingual, {}).blocked, true);
  assert.equal(speechVoiceState(multilingual, { voiceId: 'voice-id' }).voice, 'voice-id');

  const turbo = models.find(model => model.id === 'elevenlabs/eleven_v4_turbo');
  assert.ok(turbo?.categories.includes('TEXT-TO-SPEECH'));
  assert.equal(turbo?.capabilities?.acceptsVoiceId, true);

  const sound = models.find(model => model.id === 'elevenlabs/eleven_text_to_sound_v2');
  assert.equal(sound?.modality, 'audio');
  assert.equal(sound?.available, false);
  assert.ok(!sound?.categories.includes('TEXT-TO-SPEECH'));
});

test('compatible ElevenLabs speech uses Bifrost OpenAI TTS request shape', async t => {
  let request: Request | undefined;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    request = input instanceof Request ? input : new Request(input, init);
    return new Response(new Uint8Array([1, 2, 3]), {
      headers: { 'content-type': 'audio/mpeg' },
    });
  });

  const model = {
    id: 'elevenlabs/eleven_multilingual_v2',
    name: 'ElevenLabs Multilingual v2',
    displayName: 'ElevenLabs Multilingual v2',
    providerId: 'bifrost-test',
    providerKind: 'openai-compatible' as const,
    modality: 'audio' as const,
    categories: ['TEXT-TO-SPEECH'],
    costTier: 'standard' as const,
  };
  const output = await generateCompatibleSpeech({
    baseUrl: 'http://bifrost:8080/v1',
    apiKey: 'sk-bf-test',
    model,
    input: 'Hello from OpenTV.',
    voice: '21m00Tcm4TlvDq8ikWAM',
  });

  assert.equal(request?.url, 'http://bifrost:8080/v1/audio/speech');
  assert.equal(request?.headers.get('authorization'), 'Bearer sk-bf-test');
  assert.deepEqual(await request?.json(), {
    model: 'elevenlabs/eleven_multilingual_v2',
    input: 'Hello from OpenTV.',
    voice: '21m00Tcm4TlvDq8ikWAM',
    response_format: 'mp3',
  });
  assert.deepEqual([...output.buffer], [1, 2, 3]);
  assert.equal(output.mimeType, 'audio/mpeg');
});
