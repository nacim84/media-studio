import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { ASTRA_IMAGE_MODEL_ID, ASTRA_IMAGE_PROVIDER_ID, ASTRA_SCENE_MODEL_ID as model, ASTRA_SCENE_PROVIDER_ID as providerId } from '../shared/local-agent-models.ts';
import { selectMediaModel } from '../shared/model-capabilities.ts';
import { validateResolvedNodeInputs } from '../shared/node-validation.ts';
import type { CanvasNode } from '../shared/types.ts';
import { runCommand } from '../server/child-processes.ts';
import { probeMedia, resolveMediaBinaries, videoEncoderArgs } from '../server/media/ffmpeg.ts';
import { ProjectStore } from '../server/projects/store.ts';
import { renderAstraScene } from '../server/providers/astra-scene.ts';
import { createWorkflowProviderAdapter, ProviderService } from '../server/providers/store.ts';
import { WorkflowExecutor } from '../server/workflows/executor.ts';
import { defaultModelChoices } from '../web/src/platform/models.ts';

const prompt = 'A coral cone slowly sways in soft garden light';
const request = { model, providerId, mode: 'text-to-video', prompt };
const node: CanvasNode = { id: 'scene', type: 'video', position: { x: 0, y: 0 },
  data: { nodeType: 'video', status: 'idle', label: 'Scene', ...request } };
const preview: CanvasNode = { id: 'preview', type: 'image', position: { x: 0, y: 0 }, data: {
  nodeType: 'image', status: 'idle', label: 'Preview', mode: 'text-to-image', prompt,
  model: ASTRA_IMAGE_MODEL_ID, providerId: ASTRA_IMAGE_PROVIDER_ID,
} };
const animate: CanvasNode = { ...node, id: 'animation', data: { ...node.data, mode: 'image-to-video', prompt: '' } };
const fixture = new URL('../renderer/astra-scene/fixture.json', import.meta.url);
const media = await resolveMediaBinaries();
const skip = process.platform === 'win32' || !media.ffmpeg || !media.ffprobe;

test('Astra scene preflight rejects media, audio and non-pilot specs', () => {
  const input = { node, combinedPrompt: prompt, directImageCount: 0, directVideoCount: 0, directAudioCount: 0,
    hasDirectFirstFrame: false, hasDirectLastFrame: false };
  assert.equal(validateResolvedNodeInputs(input), null);
  assert.equal(validateResolvedNodeInputs({ ...input, node: preview }), null);
  const frame = { ...input, node: animate, directImageCount: 1, hasDirectFirstFrame: true, combinedPrompt: '' };
  assert.equal(validateResolvedNodeInputs(frame), null);
  assert.equal(validateResolvedNodeInputs({ ...frame, directImageCount: 2 })?.code, 'video_astra_scene_input');
  assert.equal(validateResolvedNodeInputs({ ...frame, node: preview })?.code, 'image_astra_input');
  assert.equal(validateResolvedNodeInputs({ ...input, node: { ...preview, data: { ...preview.data, batchCount: 2 } } })?.code, 'image_astra_input');
  assert.equal(validateResolvedNodeInputs({ ...input, directVideoCount: 1 })?.code, 'video_astra_scene_input');
  for (const data of [{ generateAudio: true }, { resolution: '720p' }, { batchCount: 2 }]) {
    assert.equal(validateResolvedNodeInputs({ ...input, node: { ...node, data: { ...node.data, ...data } } })?.code, 'video_astra_scene_input');
  }
});

test('Astra allows ten minutes for planning and reports a timeout before queuing Blender', { skip: process.platform === 'win32', timeout: 5000 }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'opentv-test-astra-timeout-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const bin = path.join(root, 'codex');
  await writeFile(bin, `#!${process.execPath}\nsetInterval(() => {}, 1000);`, { mode: 0o700 });
  await writeFile(path.join(root, 'worker.json'), '{"version":1}');
  const schedule = setTimeout;
  let deadline = 0;
  t.mock.method(globalThis, 'setTimeout', (fire: () => void, ms: number) => {
    if (ms < 60_000) return schedule(fire, ms);
    deadline = ms;
    return schedule(fire, 1);
  });
  await assert.rejects(renderAstraScene({ prompt }, {
    bin, home: root, env: { HOME: root }, authStore: 'file', ffmpeg: '', astraQueue: root,
  }), /planning exceeded 10 minutes/);
  assert.equal(deadline, 10 * 60_000);
  assert.deepEqual((await readdir(root)).sort(), ['codex', 'worker.json']);
});

test('Astra scene is explicit and saves the isolated worker result through the Video node', { skip, timeout: 25_000 }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'opentv-test-astra-scene-'));
  const abort = new AbortController();
  t.after(async () => { abort.abort(); await rm(root, { force: true, recursive: true }); });
  const queue = path.join(root, 'queue');
  await mkdir(queue);
  await writeFile(path.join(root, 'codex'), `#!${process.execPath}
const assert = require('node:assert/strict');
const fs = require('node:fs');
const args = process.argv.slice(2);
assert.equal(process.env.OPENAI_API_KEY, undefined);
assert.equal(process.env.OPENTV_ASTRA_SCENE_QUEUE, undefined);
if (args.includes('--version')) { console.log('codex-cli 0.179.0'); return; }
if (args.includes('login')) { console.log('Logged in using ChatGPT'); return; }
const arg = flag => args[args.indexOf(flag) + 1];
assert.equal(arg('--model'), 'gpt-6.3-astra');
assert.equal(arg('--sandbox'), 'read-only');
assert.equal(args[args.indexOf('shell_tool') - 1], '--disable');
assert.deepEqual(JSON.parse(fs.readFileSync(0, 'utf8')), { prompt: ${JSON.stringify(prompt)} });
fs.appendFileSync(process.env.HOME + '/plans', '1');
fs.copyFileSync(${JSON.stringify(fixture.pathname)}, arg('--output-last-message'));
`, { mode: 0o700 });
  const service = new ProviderService(path.join(root, 'config.json'), undefined,
    { PATH: root, HOME: root, CODEX_HOME: root, OPENTV_ASTRA_SCENE_QUEUE: queue, OPENAI_API_KEY: 'synthetic-only' });
  for (const id of ['opendesign-account', 'atlascloud']) await service.upsertProvider({ id, enabled: false });
  assert.equal((await service.listModels({ providerId, modality: 'video' }))[0]?.available, false);
  await assert.rejects(() => service.generateVideo(request), /isolated Astra Blender render worker/);
  await assert.rejects(() => service.generateVideo({ ...request, model: undefined }), /No fallback/);
  const output = path.join(root, 'worker-output.mp4');
  const encoder = await videoEncoderArgs(media.ffmpeg!, 640, 360, 24);
  await runCommand(media.ffmpeg!, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=640x360:r=24:d=5',
    '-an', ...encoder, '-threads', '2', '-pix_fmt', 'yuv420p', output], { timeout: 10_000 });
  const fixtureVideo = await readFile(output);
  const { stdout: fixturePng } = await runCommand(media.ffmpeg!, ['-nostdin', '-v', 'error', '-i', output,
    '-frames:v', '1', '-threads', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], { encoding: 'buffer', timeout: 5000 });
  const marker = path.join(queue, 'worker.json');
  await writeFile(marker, '{"version":1}');
  const models = await service.listModels({ providerId, modality: 'video', refresh: true });
  assert.deepEqual(models.map(m => [m.id, m.available]), [[model, true]]);
  assert.equal(selectMediaModel(models, [], false, 'video'), undefined);
  assert.deepEqual(defaultModelChoices(models).video, []);
  await assert.rejects(() => service.generateVideo({ ...request, requiredProviderId: 'atlascloud' }), /No fallback/);
  await assert.rejects(() => service.generateVideo({ ...request, image: '/forbidden.png' }), /without input media/);

  const imageQuery = { providerId: ASTRA_IMAGE_PROVIDER_ID, modality: 'image', refresh: true } as const;
  assert.equal((await service.listModels(imageQuery))[0]?.available, false);
  await writeFile(marker, '{"version":1,"preview":true}');
  const images = await service.listModels(imageQuery);
  assert.deepEqual(images.map(m => [m.id, m.available]), [[ASTRA_IMAGE_MODEL_ID, true]]);
  assert.deepEqual(defaultModelChoices(images).image, []);
  await assert.rejects(service.generateImage({ providerId: ASTRA_IMAGE_PROVIDER_ID, prompt }), /No fallback/);
  await assert.rejects(service.generateImage({ model: ASTRA_IMAGE_MODEL_ID, prompt, referenceImages: [fixturePng] }), /text-to-image only/);
  const store = new ProjectStore(path.join(root, 'projects'));
  const { project, canvas } = await store.createProject({ name: 'Isolated scene test', aspectRatio: '9:16' });
  await store.updateCanvas(project.id, canvas.id, { nodes: [node, preview, animate], edges: [
    { id: 'preview-frame', source: preview.id, target: animate.id, targetHandle: 'first_frame' },
  ] });
  const executor = new WorkflowExecutor(store, createWorkflowProviderAdapter(service));
  async function fakeWorker(still = false) {
    for (let attempt = 0; attempt < 100; attempt++) {
      await delay(50, undefined, { signal: abort.signal });
      const entries = await readdir(queue, { withFileTypes: true });
      const entry = entries.find(item => item.isDirectory());
      if (!entry || !(await readdir(path.join(queue, entry.name))).includes('request.json')) continue;
      const job = path.join(queue, entry.name);
      assert.deepEqual(JSON.parse(await readFile(path.join(job, 'request.json'), 'utf8')),
        { scene: JSON.parse(await readFile(fixture, 'utf8')), ...(still && { output: 'png' }) });
      await writeFile(path.join(job, 'output.part'), still ? fixturePng : fixtureVideo);
      await rename(path.join(job, 'output.part'), path.join(job, still ? 'output.png' : 'output.mp4'));
      return;
    }
    assert.fail('No scene reached the isolated worker queue.');
  }
  const [result] = await Promise.all([executor.runNode(project.id, canvas.id, node.id), fakeWorker()]);
  assert.equal(result.job.status, 'completed', result.job.error);
  const saved = (await store.getCanvas(project.id, canvas.id)).nodes[0].data.outputAssets?.[0];
  assert.ok(saved?.relativePath);
  const video = await probeMedia(await store.resolveAssetAbsolutePath(project.id, saved.relativePath));
  assert.deepEqual([video.videoCodec, video.hasAudio, video.width, video.height, video.durationSec], ['h264', false, 640, 360, 5]);
  const [image] = await Promise.all([executor.runNode(project.id, canvas.id, preview.id), fakeWorker(true)]);
  assert.equal(image.job.status, 'completed', image.job.error);
  const asset = (await store.getCanvas(project.id, canvas.id)).nodes.find(n => n.id === preview.id)?.data.outputAssets?.[0];
  assert.ok(asset?.relativePath && asset.mimeType === 'image/png');
  const png = await readFile(await store.resolveAssetAbsolutePath(project.id, asset.relativePath));
  assert.equal(png.includes(prompt), false);
  const [clip] = await Promise.all([executor.runNode(project.id, canvas.id, animate.id), fakeWorker()]);
  assert.equal(clip.job.status, 'completed', clip.job.error);
  const replay = { ...request, mode: 'image-to-video', prompt: '' };
  await assert.rejects(service.generateVideo({ ...replay, image: fixturePng }), /original, unedited/);
  png[48] ^= 1;
  await assert.rejects(service.generateVideo({ ...replay, image: png }));
  assert.equal(await readFile(path.join(root, 'plans'), 'utf8'), '11', 'Only text-to-video and text-to-image may call Astra');
  assert.deepEqual(await readdir(queue), ['worker.json']);
});
