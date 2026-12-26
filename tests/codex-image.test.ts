import assert from 'node:assert/strict';
import { chmod, mkdtemp, mkdir, readFile, readdir, rm, watch, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { CODEX_IMAGE_MODEL_ID, CODEX_IMAGE_PROVIDER_ID } from '../shared/local-agent-models.ts';
import { selectMediaModel } from '../shared/model-capabilities.ts';
import { resolveMediaBinaries } from '../server/media/ffmpeg.ts';
import { ProjectStore } from '../server/projects/store.ts';
import { createWorkflowProviderAdapter, ProviderService } from '../server/providers/store.ts';
import { WorkflowExecutor } from '../server/workflows/executor.ts';
import { evaluateCanvasNodeAvailability } from '../web/src/components/canvas/nodeModelAvailability.ts';
import { defaultModelChoices, modelDefaults } from '../web/src/platform/models.ts';
import { needsProviderSetupForNode } from '../web/src/utils/providerReadiness.ts';
import type { CanvasNode } from '../shared/types.ts';

const skip = process.platform === 'win32' || !(await resolveMediaBinaries()).ffmpeg;
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
const request = { model: CODEX_IMAGE_MODEL_ID, providerId: CODEX_IMAGE_PROVIDER_ID, prompt: 'Alpine sunrise' };
const node: CanvasNode = {
  id: 'keyframe', type: 'image', position: { x: 250, y: 180 },
  data: { nodeType: 'image', status: 'idle', label: 'Keyframe', model: request.model, providerId: request.providerId, prompt: request.prompt, mode: ' ' },
};

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'opentv-codex-image-test-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const home = path.join(root, 'codex home');
  await mkdir(home);
  await writeFile(path.join(home, 'auth-mode'), 'ChatGPT');
  await writeFile(path.join(root, 'codex'), `#!${process.execPath}
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const home = process.env.CODEX_HOME;
assert.equal(process.env.OPENAI_API_KEY, undefined);
assert.equal(process.env.OPENAI_BASE_URL, undefined);
assert.equal(process.env.OPENTV_MCP_URL, undefined);
assert.equal(process.env.HTTPS_PROXY, 'http://127.0.0.1:9');
if (args.includes('--version')) {
  console.log('codex-cli 0.179.0');
} else {
  const expectedStore = fs.existsSync(path.join(home, 'config.toml')) ? 'keyring' : 'file';
  assert.ok(args.includes('cli_auth_credentials_store="' + expectedStore + '"'));
  assert.ok(!args.some(arg => arg.includes('custom-provider')));
  if (args.includes('login')) {
    console.error('Logged in using ' + fs.readFileSync(path.join(home, 'auth-mode'), 'utf8'));
    return;
  }
  assert.ok(args.includes('forced_login_method="chatgpt"'));
  for (const arg of ['--ignore-user-config', '--ephemeral', '--json', 'read-only', 'shell_tool', 'mcp_servers={}', 'web_search="disabled"']) assert.ok(args.includes(arg), arg);
  const input = fs.readFileSync(0, 'utf8');
  assert.ok(!args.some(arg => arg.includes(JSON.parse(input).prompt)));
  assert.deepEqual(fs.readdirSync('.'), []);
  const id = randomUUID();
  const dir = path.join(home, 'generated_images', id);
  fs.appendFileSync(path.join(home, 'submitted'), input + '\\n');
  console.log(JSON.stringify({ type: 'thread.started', thread_id: id }));
  const prompt = JSON.parse(input).prompt;
  fs.mkdirSync(dir, { recursive: true });
  const name = prompt === 'Alpine sunrise' ? 'call_direct1.png' : 'exec-' + randomUUID() + '.png';
  if (prompt === 'symlink') {
    fs.symlinkSync(path.join(home, 'auth-mode'), path.join(dir, name));
  } else {
    const image = Buffer.from('${png}', 'base64');
    const noPixels = Buffer.concat([image.subarray(0, 33), image.subarray(-12)]);
    fs.writeFileSync(path.join(dir, name), prompt === 'truncated image' ? noPixels : image);
  }
  if (prompt === 'read-only output dir') fs.chmodSync(dir, 0o500);
  if (prompt === 'cancel after image') {
    fs.writeFileSync(path.join(home, 'image-ready'), '1');
    setInterval(() => {}, 1000);
  } else {
    console.log(JSON.stringify({ type: 'turn.completed' }));
  }
}
`, { mode: 0o700 });
  const config = path.join(root, 'config.json');
  const service = new ProviderService(config, undefined, {
    PATH: root, HOME: root, CODEX_HOME: home,
    OPENAI_API_KEY: 'synthetic-not-for-child', OPENAI_BASE_URL: 'http://127.0.0.1:9',
    OPENTV_MCP_URL: 'http://127.0.0.1:9/mcp', HTTPS_PROXY: 'http://127.0.0.1:9',
  });
  for (const id of ['opendesign-account', 'atlascloud']) await service.upsertProvider({ id, enabled: false });
  return { root, home, config, service };
}

test('Codex Image is an explicit node model and saves one local CLI PNG as an OpenTV output', { skip }, async t => {
  const { root, home, config, service } = await fixture(t);
  await writeFile(path.join(home, 'config.toml'), 'cli_auth_credentials_store = "keyring"\nmodel_provider = "custom-provider"\n');
  const models = await service.listModels({ providerId: CODEX_IMAGE_PROVIDER_ID, modality: 'image' });
  assert.equal(models[0]?.id, CODEX_IMAGE_MODEL_ID);
  assert.equal(models[0]?.available, true);
  assert.deepEqual(await service.listModels({ providerId: CODEX_IMAGE_PROVIDER_ID, modality: 'video' }), []);
  assert.deepEqual(await new ProviderService(config).listModels({ providerId: CODEX_IMAGE_PROVIDER_ID }), []);
  assert.equal(selectMediaModel(models, [], false, 'image', undefined, 'text-to-image'), undefined);
  assert.deepEqual(defaultModelChoices(models).image, []);
  assert.deepEqual(modelDefaults(models, { image: CODEX_IMAGE_MODEL_ID }), {});
  assert.equal((await service.resolveModel(request.model, 'image', request.providerId, undefined, { mode: ' ' })).model.id, request.model);
  const padded = { ...node, data: { ...node.data, model: ` ${CODEX_IMAGE_MODEL_ID} ` } };
  assert.equal(needsProviderSetupForNode(padded, null, [], true, models), false);
  assert.equal(evaluateCanvasNodeAvailability({
    node: padded, models, providers: [], accountStatus: null, modelsLoaded: true, modelWarnings: [], isZh: false,
    forExecution: true,
  }).ready, true);

  const store = new ProjectStore(path.join(root, 'projects'));
  const { project, canvas } = await store.createProject({ name: 'Codex image test' });
  await store.updateCanvas(project.id, canvas.id, { nodes: [node], edges: [] });
  const executor = new WorkflowExecutor(store, createWorkflowProviderAdapter(service));
  const result = await executor.runNode(project.id, canvas.id, node.id);
  assert.equal(result.job.status, 'completed');
  const output = (await store.getCanvas(project.id, canvas.id)).nodes[0].data.outputAssets?.[0];
  assert.ok(output?.relativePath);
  const source = { ...node, id: 'reference', data: { ...node.data, outputAssets: [output] } };
  for (const plannedNodeIds of [undefined, new Set([source.id])]) {
    const blocked = evaluateCanvasNodeAvailability({
      canvas: { ...canvas, nodes: [padded, source], edges: [{ id: 'edge', source: source.id, target: padded.id }] },
      node: padded, plannedNodeIds, models, providers: [], accountStatus: null, modelsLoaded: true, modelWarnings: [],
      isZh: false, forExecution: true,
    });
    assert.equal(blocked.ready, false);
    if (!blocked.ready) assert.match(blocked.reason, /image|reference/i);
  }
  const file = await store.resolveAssetAbsolutePath(project.id, output.relativePath);
  assert.deepEqual(await readFile(file), Buffer.from(png, 'base64'));
  assert.deepEqual(await readdir(path.join(home, 'generated_images')), []);
  const input = JSON.parse((await readFile(path.join(home, 'submitted'), 'utf8')).trim());
  assert.equal(input.prompt, request.prompt);
});

test('Codex Image refuses a key login, incompatible routes and non-regular output without cloud fallback', { skip }, async t => {
  const { home, service } = await fixture(t);
  const beforeDispatch = () => Promise.reject(new Error('not authorized'));
  await assert.rejects(() => service.generateImage({ ...request, beforeDispatch }), /not authorized/);
  await assert.rejects(() => service.generateImage({ ...request, requiredProviderId: 'atlascloud' }), /No fallback/);
  await assert.rejects(() => service.generateImage({ ...request, referenceImages: [Buffer.from(png, 'base64')] }), /text-to-image only/);
  await assert.rejects(() => service.generateImage({ ...request, mode: 'upscale' }), /text-to-image only/);
  await assert.rejects(() => readFile(path.join(home, 'submitted')), { code: 'ENOENT' });

  await assert.rejects(() => service.generateImage({ ...request, prompt: 'symlink' }), /did not return a usable image/);
  await assert.rejects(() => service.generateImage({ ...request, prompt: 'truncated image' }), /did not return a usable image/);
  assert.equal(await readFile(path.join(home, 'auth-mode'), 'utf8'), 'ChatGPT');
  await writeFile(path.join(home, 'auth-mode'), 'API key');
  const models = await service.listModels({ providerId: CODEX_IMAGE_PROVIDER_ID, refresh: true });
  assert.equal(models[0]?.available, false);
  assert.equal(evaluateCanvasNodeAvailability({
    node, models, providers: [], accountStatus: null, modelsLoaded: true, modelWarnings: [], isZh: false,
  }).ready, false);
  await assert.rejects(() => createWorkflowProviderAdapter(service).validateMediaBindings([node]), /Sign in to Codex with ChatGPT/);
  await assert.rejects(() => service.generateImage({ ...request, beforeDispatch }), /Sign in to Codex with ChatGPT/);
  assert.equal((await readFile(path.join(home, 'submitted'), 'utf8')).trim().split('\n').length, 2);
});

test('cancelling Codex after it writes a PNG removes that turn’s temporary output', { skip }, async t => {
  const { home, service } = await fixture(t);
  const controller = new AbortController();
  t.after(() => controller.abort());
  const files = watch(home, { signal: AbortSignal.timeout(5000) });
  const ready = (async () => {
    for await (const event of files) if (event.filename === 'image-ready') return;
  })();
  const stopped = assert.rejects(() => service.generateImage({ ...request, prompt: 'cancel after image', signal: controller.signal }), /cancelled/);
  await ready;
  controller.abort(new Error('cancelled'));
  await stopped;
  assert.deepEqual(await readdir(path.join(home, 'generated_images')), []);
});

test('a temporary file cleanup failure does not discard a valid Codex PNG', { skip: skip || process.getuid?.() === 0 }, async t => {
  const { home, service } = await fixture(t);
  const output = path.join(home, 'generated_images');
  try {
    const result = await service.generateImage({ ...request, prompt: 'read-only output dir' });
    assert.deepEqual(result.outputs[0].buffer, Buffer.from(png, 'base64'));
    assert.equal((await readdir(output)).length, 1);
  } finally {
    for (const dir of await readdir(output)) await chmod(path.join(output, dir), 0o700);
  }
});
