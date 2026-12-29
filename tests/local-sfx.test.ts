import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ProjectStore } from '../server/projects/store.ts';
import { createWorkflowProviderAdapter, ProviderService } from '../server/providers/store.ts';
import { WorkflowExecutor } from '../server/workflows/executor.ts';
import { defaultModelChoices } from '../web/src/platform/models.ts';

const request = { model: 'local:sfx', providerId: 'local-sfx', mode: 'text-to-sfx', audioTrackKind: 'sfx', prompt: 'clic' } as const;

test('Local SFX is explicit, bounded, reproducible and saves a WAV on the canvas without any cloud provider', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'opentv-local-sfx-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const service = new ProviderService(path.join(root, 'config.json'));
  await service.upsertProvider({ id: 'opendesign-account', enabled: false });
  await service.upsertProvider({ id: 'atlascloud', enabled: false });
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network request'); });
  const models = await service.listModels({ providerId: request.providerId, modality: 'audio' });
  assert.deepEqual(models.map(m => m.id), [request.model]);
  assert.deepEqual(defaultModelChoices(models).audio, []);
  assert.deepEqual(await service.resolveNodeModelBinding({ nodeType: 'audio', model: request.model }),
    { model: request.model, providerId: request.providerId });

  const generate = async (prompt: string) => {
    const result = await service.generateAudio({ ...request, prompt, duration: 0.1 });
    assert.equal(result.estimatedCostUsd, 0);
    const [{ buffer, mimeType }] = result.outputs;
    assert.equal(mimeType, 'audio/wav');
    assert.equal(buffer.toString('ascii', 0, 4), 'RIFF');
    assert.equal(buffer.readUInt32LE(24), 44100);
    assert.equal(buffer.readUInt32LE(40), 8820);
    assert.equal(buffer.length, 8864);
    assert.ok(buffer.subarray(44).some(Boolean));
    return buffer;
  };
  const click = await generate('clic');
  assert.deepEqual(await generate('click'), click);
  const impact = await generate('impact');
  assert.notDeepEqual(impact, click);
  assert.notDeepEqual(await generate('souffle'), impact);
  for (const patch of [{ duration: 4 }, { duration: NaN }, { prompt: 'rain' }, { voice: 'siwis' },
    { mode: 'text-to-speech' }, { requiredProviderId: 'atlascloud' }, { model: '' }]) {
    await assert.rejects(service.generateAudio({ ...request, ...patch }));
  }
  await assert.rejects(service.generateAudio({ ...request, signal: AbortSignal.abort() }), { name: 'AbortError' });
  const store = new ProjectStore(path.join(root, 'projects'));
  const { project, canvas } = await store.createProject({ name: 'Local SFX', aspectRatio: '16:9' });
  const { node } = await store.addNode(project.id, canvas.id, { type: 'audio', data: { ...request, durationSec: 0.1 } });
  const executor = new WorkflowExecutor(store, createWorkflowProviderAdapter(service));
  const { job } = await executor.runNode(project.id, canvas.id, node.id);
  assert.equal(job.status, 'completed', job.error);
  const ref = (await store.getCanvas(project.id, canvas.id)).nodes.find(n => n.id === node.id)?.data.outputAssets?.[0];
  assert.ok(ref?.relativePath);
  assert.ok(ref.relativePath.endsWith('.wav') && ref.role === 'sfx');
  assert.deepEqual(await readFile(await store.resolveAssetAbsolutePath(project.id, ref.relativePath)), click);
  assert.equal(fetch.mock.callCount(), 0);
});
