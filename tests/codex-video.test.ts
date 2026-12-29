import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { CODEX_VIDEO_MODEL_ID, CODEX_VIDEO_PROVIDER_ID } from '../shared/local-agent-models.ts';
import { selectMediaModel } from '../shared/model-capabilities.ts';
import type { CanvasNode } from '../shared/types.ts';
import { runCommand } from '../server/child-processes.ts';
import { probeMedia, resolveMediaBinaries } from '../server/media/ffmpeg.ts';
import { toAssetRef } from '../server/projects/asset-paths.ts';
import { ProjectStore } from '../server/projects/store.ts';
import { createWorkflowProviderAdapter, ProviderService } from '../server/providers/store.ts';
import { WorkflowExecutor } from '../server/workflows/executor.ts';
import { evaluateCanvasNodeAvailability } from '../web/src/components/canvas/nodeModelAvailability.ts';
import { defaultModelChoices } from '../web/src/platform/models.ts';
import { needsProviderSetupForNode } from '../web/src/utils/providerReadiness.ts';

const binaries = await resolveMediaBinaries();
const skip = process.platform === 'win32' || !binaries.ffmpeg || !binaries.ffprobe;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
const request = { model: CODEX_VIDEO_MODEL_ID, providerId: CODEX_VIDEO_PROVIDER_ID, mode: 'image-to-video', prompt: 'Slow zoom in', duration: 2 };

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'opentv-test-codex-video-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const home = path.join(root, 'codex-home');
  await mkdir(home);
  await writeFile(path.join(home, 'auth-mode'), 'ChatGPT');
  const submitted = path.join(home, 'submitted');
  await writeFile(path.join(root, 'codex'), `#!${process.execPath}
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
assert.equal(process.env.OPENAI_API_KEY, undefined);
if (args.includes('--version')) { console.log('codex-cli 0.179.0'); return; }
if (args.includes('login')) {
  console.log('Logged in using ' + fs.readFileSync(path.join(process.env.CODEX_HOME, 'auth-mode'), 'utf8'));
  return;
}
for (const arg of ['--ignore-user-config', '--ephemeral', 'read-only', 'shell_tool', 'mcp_servers={}', 'web_search="disabled"', 'forced_login_method="chatgpt"']) assert.ok(args.includes(arg), arg);
assert.equal(args[args.indexOf('--model') + 1], 'gpt-6.3-astra');
assert.ok(!args.includes('--image'));
assert.equal(args[args.indexOf('image_generation') - 1], '--disable');
const schema = JSON.parse(fs.readFileSync(args[args.indexOf('--output-schema') + 1], 'utf8'));
assert.equal(schema.additionalProperties, false);
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
assert.deepEqual(Object.keys(input).sort(), ['aspectRatio','duration','prompt','source','sourceDuration']);
fs.appendFileSync(path.join(process.env.CODEX_HOME, 'submitted'), JSON.stringify(input) + '\\n');
const plan = { action: 'render', framing: 'crop', motion: input.source === 'image' ? 'zoom-in' : 'none', trim: input.source === 'image' ? 'start' : 'end', fade: 'out' };
if (input.prompt === 'invalid') plan.motion = 'movie=https://example.com';
if (input.prompt === 'unsupported') plan.action = 'unsupported';
fs.writeFileSync(args[args.indexOf('--output-last-message') + 1], JSON.stringify(plan));
`, { mode: 0o700 });
  const config = path.join(root, 'config.json');
  const service = new ProviderService(config, undefined, { PATH: root, HOME: root, CODEX_HOME: home, OPENAI_API_KEY: 'synthetic-only' });
  for (const id of ['opendesign-account', 'atlascloud']) await service.upsertProvider({ id, enabled: false });
  return { root, home, submitted, config, service };
}

test('Codex Video is an explicit catalog model and saves a silent MP4 through the Video node', { skip }, async t => {
  const { root, config, service, submitted } = await fixture(t);
  const models = await service.listModels({ providerId: request.providerId, modality: 'video' });
  assert.deepEqual(models.map(m => [m.id, m.available]), [[request.model, true]]);
  assert.deepEqual(await service.listModels({ providerId: request.providerId, modality: 'image' }), []);
  assert.deepEqual(await new ProviderService(config).listModels({ providerId: request.providerId }), []);
  assert.equal(selectMediaModel(models, [], false, 'video'), undefined);
  assert.deepEqual(defaultModelChoices(models).video, []);
  assert.deepEqual(await service.resolveNodeModelBinding({ nodeType: 'video', model: request.model }),
    { model: request.model, providerId: request.providerId });

  const store = new ProjectStore(path.join(root, 'projects'));
  const { project, canvas } = await store.createProject({ name: 'Codex Video local test' });
  const source = path.join(root, 'source.jpeg');
  await runCommand(binaries.ffmpeg!, ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=64x64',
    '-frames:v', '1', '-update', '1', source]);
  const asset = await store.saveAssetBuffer(project.id, { filename: 'source.jpeg', buffer: await readFile(source), kind: 'image', role: 'first_frame' });
  const node: CanvasNode = {
    id: 'edit', type: 'video', position: { x: 250, y: 180 },
    data: { nodeType: 'video', status: 'idle', label: 'Edit', model: request.model, providerId: request.providerId,
      prompt: request.prompt, mode: 'image-to-video', aspectRatio: '16:9', durationSec: 2, inputAssets: [toAssetRef(asset)] },
  };
  const availability = { models, providers: [], accountStatus: null, modelsLoaded: true, modelWarnings: [], isZh: false };
  assert.equal(needsProviderSetupForNode(node, null, [], true, models), false);
  assert.equal(evaluateCanvasNodeAvailability({ ...availability, node, forExecution: true }).ready, true);
  assert.equal(evaluateCanvasNodeAvailability({ ...availability, node: { ...node, data: { ...node.data, mode: 'text-to-video' } } }).ready, false);
  await store.updateCanvas(project.id, canvas.id, { nodes: [node], edges: [] });
  const result = await new WorkflowExecutor(store, createWorkflowProviderAdapter(service)).runNode(project.id, canvas.id, node.id);
  assert.equal(result.job.status, 'completed', result.job.error);
  const output = (await store.getCanvas(project.id, canvas.id)).nodes[0].data.outputAssets?.[0];
  assert.ok(output?.relativePath);
  const file = await store.resolveAssetAbsolutePath(project.id, output.relativePath);
  const rendered = await probeMedia(file);
  assert.deepEqual([rendered.videoCodec, rendered.hasAudio, rendered.durationSec, rendered.width, rendered.height], ['h264', false, 2, 1280, 720]);

  const clipped = await service.generateVideo({ ...request, mode: 'video-to-video', video: file,
    prompt: 'Use the end of the clip and fade to black', duration: 1, aspectRatio: '9:16' });
  const clip = path.join(root, 'trim.mp4');
  await writeFile(clip, clipped.outputs[0].buffer);
  const trimmed = await probeMedia(clip);
  assert.deepEqual([trimmed.videoCodec, trimmed.hasAudio, trimmed.durationSec, trimmed.width, trimmed.height], ['h264', false, 1, 720, 1280]);
  const plans = (await readFile(submitted, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(plans.map(plan => plan.source), ['image', 'video']);
});

test('Codex Video rejects unsupported plans, remote media and unauthorized dispatch without fallback', { skip }, async t => {
  const { service, home, submitted } = await fixture(t);
  await assert.rejects(() => service.generateVideo({ ...request, image: png, beforeDispatch: async () => { throw new Error('not authorized'); } }), /not authorized/);
  await assert.rejects(() => service.generateVideo({ ...request, image: png, requiredProviderId: 'atlascloud' }), /No fallback/);
  await assert.rejects(() => service.generateVideo({ ...request, mode: 'text-to-video' }), /Image to Video and Video Edit only/);
  await assert.rejects(() => service.generateVideo({ ...request, image: 'https://example.com/image.png' }), /local media file/);
  await assert.rejects(() => service.generateVideo({ ...request, image: png, generateAudio: true }), /without audio/);
  await assert.rejects(() => readFile(submitted), { code: 'ENOENT' });
  await assert.rejects(() => service.generateVideo({ ...request, image: png, prompt: 'invalid' }), /valid edit plan/);
  await assert.rejects(() => service.generateVideo({ ...request, image: png, prompt: 'unsupported' }), /cannot animate subjects/);
  await writeFile(path.join(home, 'auth-mode'), 'API key');
  assert.equal((await service.listModels({ providerId: request.providerId, refresh: true }))[0]?.available, false);
  await assert.rejects(() => service.generateVideo({ ...request, image: png }), /Sign in to Codex with ChatGPT/);
  assert.equal((await readFile(submitted, 'utf8')).trim().split('\n').length, 2);
});
