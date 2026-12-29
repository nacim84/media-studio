import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../server/index.ts';
import { toAssetRef } from '../server/projects/asset-paths.ts';
import { ASTRA_IMAGE_MODEL_ID, ASTRA_IMAGE_PROVIDER_ID, ASTRA_SCENE_MODEL_ID, ASTRA_SCENE_PROVIDER_ID, CODEX_IMAGE_MODEL_ID, CODEX_IMAGE_PROVIDER_ID, CODEX_VIDEO_MODEL_ID, CODEX_VIDEO_PROVIDER_ID, CODEX_VIDEO_MODES } from '../shared/local-agent-models.ts';
import type { CanvasNodeData, ModelDescriptor } from '../shared/types.ts';
import { getTranslations } from '../web/src/i18n/index.ts';
import { browserTestConfig, launchBrowser, resolveChromeBinary } from './helpers/browser.ts';

const codexImage: ModelDescriptor = {
  id: CODEX_IMAGE_MODEL_ID, name: 'Codex Image', displayName: 'Codex Image', priceLabel: 'ChatGPT',
  providerId: CODEX_IMAGE_PROVIDER_ID, providerKind: 'local-agent', modality: 'image', available: true,
  categories: ['text-to-image'], supportedModes: ['text-to-image'], costTier: 'standard', estimatedSeconds: 90,
  description: 'Text to Image via Codex CLI, using your ChatGPT plan.',
};

const codexVideo: ModelDescriptor = {
  id: CODEX_VIDEO_MODEL_ID, name: 'Codex / Astra Local Video', displayName: 'Codex / Astra Local Video', priceLabel: 'ChatGPT',
  providerId: CODEX_VIDEO_PROVIDER_ID, providerKind: 'local-agent', modality: 'video', available: true,
  categories: [...CODEX_VIDEO_MODES], supportedModes: [...CODEX_VIDEO_MODES], costTier: 'standard',
  supportsAudioOutput: false, description: 'Local edit of one image or clip with Astra and FFmpeg.',
  capabilities: { resolutions: ['720p'], defaultResolution: '720p', durations: [1, 2, 3, 4, 5], defaultDuration: 5 },
};

const astraImage: ModelDescriptor = {
  ...codexImage, id: ASTRA_IMAGE_MODEL_ID, providerId: ASTRA_IMAGE_PROVIDER_ID,
  name: 'Codex / Astra Blender Image', displayName: 'Codex / Astra Blender Image',
  capabilities: { resolutions: ['360p', '720p'], defaultResolution: '360p', aspectRatios: ['16:9', '9:16', '1:1'], defaultAspectRatio: '16:9' },
};
const astraScene: ModelDescriptor = {
  ...codexVideo, id: ASTRA_SCENE_MODEL_ID, providerId: ASTRA_SCENE_PROVIDER_ID,
  name: 'Codex / Astra Blender Scene', displayName: 'Codex / Astra Blender Scene',
  categories: ['text-to-video', 'image-to-video'], supportedModes: ['text-to-video', 'image-to-video'],
  description: 'Text to animated 3D scene, rendered on an isolated Blender worker.', estimatedSeconds: 600,
  capabilities: { ...astraImage.capabilities, durations: [3, 4, 5, 6, 7, 8, 9, 10], defaultDuration: 5 },
};

for (const [type, model, chained, reuse] of [
  ['image', codexImage, false], ['video', codexVideo, false], ['video', astraScene, false], ['video', codexVideo, true],
  ['image', astraImage, false], ['video', astraScene, false, true],
] as const) test(`select ${model.name} on a ${reuse ? 'preview ' : chained ? 'chained ' : ''}${type} node without OpenDesign sign-in`, async t => {
  const executablePath = resolveChromeBinary();
  const webDistDir = path.resolve('web/dist');
  if (!executablePath || !existsSync(path.join(webDistDir, 'index.html'))) return t.skip('Requires a built web/dist and Chrome');
  const root = await mkdtemp(path.join(tmpdir(), `opentv-codex-${type}-browser-`));
  const handle = await createServer({
    projectsDir: path.join(root, 'projects'), configPath: path.join(root, 'config.json'),
    templatesPath: path.join(root, 'templates.json'), webDistDir, enableWatcher: false,
  });
  t.after(async () => { await handle.close(); await rm(root, { force: true, recursive: true }); });
  await handle.providers.upsertProvider({ id: 'opendesign-account', enabled: false });
  const { url } = await handle.listen(0, '127.0.0.1');
  const defaultResponse = await fetch(`${url}/api/settings`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Origin: url },
    body: JSON.stringify({ defaultModels: { [type]: model.id } }),
  });
  assert.equal(defaultResponse.status, 400);
  assert.match((await defaultResponse.json()).error, /not as a settings default/);
  const browser = await launchBrowser(t, { executablePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const { project, canvas } = await handle.store.createProject({ name: `${model.name} example` });
  const data: Partial<CanvasNodeData> = { prompt: 'Alpine sunrise', mode: 'text-to-image' };
  if (chained) {
    Object.assign(data, { prompt: 'Fade to black', mode: 'video-extend' });
  } else if (model.id === ASTRA_SCENE_MODEL_ID && !reuse) {
    Object.assign(data, { prompt: 'A flower moving in a gentle breeze', mode: 'text-to-video' });
  } else if (type === 'video') {
    const source = await handle.store.saveAssetBuffer(project.id, {
      filename: 'source.png', kind: 'image', role: 'first_frame',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64'),
    });
    Object.assign(data, { prompt: reuse ? '' : 'Slow zoom in', mode: 'image-to-video', inputAssets: [toAssetRef(source)] });
  }
  const { node } = await handle.store.addNode(project.id, canvas.id, { type, position: { x: 290, y: 180 }, data });
  if (chained) {
    const { node: source } = await handle.store.addNode(project.id, canvas.id, { type: 'video', position: { x: -40, y: 180 }, data: { mode: 'text-to-video' } });
    await handle.store.updateCanvas(project.id, canvas.id, { edges: [{ id: 'clip', source: source.id, target: node.id, sourceHandle: 'out', targetHandle: 'video' }] });
  }
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: 1280, height: 800 });
  await page.setRequestInterception(true);
  let available = false;
  page.on('request', req => {
    const requestUrl = new URL(req.url());
    if (requestUrl.origin !== url) { void req.abort(); return; }
    if (requestUrl.pathname === '/api/models') {
      const models = !available ? [] : chained ? [codexVideo, astraScene] : [model];
      void req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ models }) });
      return;
    }
    void req.continue();
  });
  const picker = '[data-testid="dock-models-btn"]';
  const codex = `[data-testid="${chained ? 'dock-model-switch' : 'dock-local-agent'}-${model.id}"]`;
  async function openPicker() {
    await page.goto(`${url}/projects/${project.id}/canvas/${canvas.id}?lang=zh-CN`, { waitUntil: 'domcontentloaded' });
    const nodeSelector = `[data-id="${node.id}"]`;
    await page.waitForSelector(nodeSelector, { visible: true });
    await page.click(nodeSelector);
    await page.waitForSelector(picker, { visible: true });
    await page.click(picker);
  }
  await openPicker();
  assert.equal(await page.$(codex), null);
  const captures = browserTestConfig.screenshots;
  const captureName = chained ? 'astra-chained' : reuse ? 'astra-preview' : model.id.replace(':', '-');
  if (captures) await page.screenshot({ path: path.join(captures, `${captureName}-before.png`) });
  available = true;
  await openPicker();
  if (captures && chained) await page.screenshot({ path: path.join(captures, `${captureName}-with-catalog.png`) });
  await page.waitForSelector(codex, { visible: true });
  if (chained) {
    const blockedRows = '[data-testid="dock-models-popover"] [data-compatible="false"][data-available="false"]';
    const reasons = await page.$$eval(blockedRows, rows => rows.map(row => row.textContent));
    const { removeMedia } = getTranslations('zh-CN').astraScene;
    assert.ok(reasons.some(text => text?.includes(astraScene.displayName) && text.includes(removeMedia)));
  }
  if (captures) await page.screenshot({ path: path.join(captures, `${captureName}-after.png`) });
  const save = page.waitForResponse(response => response.ok() && response.request().method() === 'PUT' &&
    new URL(response.url()).pathname === `/api/projects/${project.id}/canvases/${canvas.id}`);
  await page.click(codex);
  await save;
  if (!chained) {
    await page.waitForFunction(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-testid="dock-run-btn"]');
      return button && !button.disabled;
    });
  }
  if (reuse) assert.ok((await page.$eval('.otv-param-dock', dock => dock.textContent))?.includes(getTranslations('zh-CN').astraScene.savedMotion));
  const updated = await handle.store.getCanvas(project.id, canvas.id);
  const saved = updated.nodes.find(item => item.id === node.id)!;
  if (chained) {
    assert.equal(saved.data.mode, 'video-to-video');
    assert.deepEqual(updated.edges.map(edge => [edge.id, edge.targetHandle]), [['clip', 'video']]);
  }
  assert.equal(saved.data.model, model.id);
  assert.equal(saved.data.providerId, model.providerId);
  if (model.capabilities) assert.equal(saved.data.resolution, model.capabilities.defaultResolution);
  if (model.id === ASTRA_IMAGE_MODEL_ID || model.id === ASTRA_SCENE_MODEL_ID) {
    assert.equal(saved.data.aspectRatio, '16:9');
    await page.click('[data-testid="dock-params-btn"]');
    const panel = '[data-testid="dock-params-popover"]';
    await page.waitForSelector(panel, { visible: true });
    const labels = await page.$$eval(`${panel} button`, buttons => buttons.map(button => button.textContent?.trim()));
    for (const label of ['9:16', '1:1', '360P', '720P', ...(type === 'video' ? ['3s', '10s'] : [])]) assert.ok(labels.includes(label), label);
  }
  if (model.id === ASTRA_SCENE_MODEL_ID) {
    assert.equal(saved.data.mode, reuse ? 'image-to-video' : 'text-to-video');
    assert.equal(saved.data.durationSec, 5);
    assert.equal(saved.data.inputAssets?.length ?? 0, reuse ? 1 : 0);
    assert.ok(!saved.data.generateAudio);
  }
});
