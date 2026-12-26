import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../server/index.ts';
import { CODEX_IMAGE_MODEL_ID, CODEX_IMAGE_PROVIDER_ID } from '../shared/local-agent-models.ts';
import type { ModelDescriptor } from '../shared/types.ts';
import { browserTestConfig, launchBrowser, resolveChromeBinary } from './helpers/browser.ts';

const codexImage: ModelDescriptor = {
  id: CODEX_IMAGE_MODEL_ID, name: 'Codex Image', displayName: 'Codex Image', priceLabel: 'ChatGPT',
  providerId: CODEX_IMAGE_PROVIDER_ID, providerKind: 'local-agent', modality: 'image', available: true,
  categories: ['text-to-image'], supportedModes: ['text-to-image'], costTier: 'standard', estimatedSeconds: 90,
  description: 'Text to Image via Codex CLI, using your ChatGPT plan.',
};

test('select Codex Image in the Image node picker without OpenDesign sign-in', async t => {
  const executablePath = resolveChromeBinary();
  const webDistDir = path.resolve('web/dist');
  if (!executablePath || !existsSync(path.join(webDistDir, 'index.html'))) return t.skip('Requires a built web/dist and Chrome');
  const root = await mkdtemp(path.join(tmpdir(), 'opentv-codex-image-browser-'));
  const handle = await createServer({
    projectsDir: path.join(root, 'projects'), configPath: path.join(root, 'config.json'),
    templatesPath: path.join(root, 'templates.json'), webDistDir, enableWatcher: false,
  });
  t.after(async () => { await handle.close(); await rm(root, { force: true, recursive: true }); });
  await handle.providers.upsertProvider({ id: 'opendesign-account', enabled: false });
  const { url } = await handle.listen(0, '127.0.0.1');
  const defaultResponse = await fetch(`${url}/api/settings`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Origin: url },
    body: JSON.stringify({ defaultModels: { image: CODEX_IMAGE_MODEL_ID } }),
  });
  assert.equal(defaultResponse.status, 400);
  assert.match((await defaultResponse.json()).error, /Select Codex Image on an Image node/);
  const browser = await launchBrowser(t, { executablePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const { project, canvas } = await handle.store.createProject({ name: 'Codex Image example' });
  const { node } = await handle.store.addNode(project.id, canvas.id, {
    type: 'image', position: { x: 290, y: 180 }, data: { prompt: 'Alpine sunrise', mode: 'text-to-image' },
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: 1280, height: 800 });
  await page.setRequestInterception(true);
  let available = false;
  page.on('request', req => {
    const requestUrl = new URL(req.url());
    if (requestUrl.origin !== url) { void req.abort(); return; }
    if (requestUrl.pathname === '/api/models') {
      void req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: available ? [codexImage] : [] }) });
      return;
    }
    void req.continue();
  });
  const picker = '[data-testid="dock-models-btn"]';
  const codex = `[data-testid="dock-local-agent-${CODEX_IMAGE_MODEL_ID}"]`;
  async function openPicker() {
    await page.goto(`${url}/projects/${project.id}/canvas/${canvas.id}`, { waitUntil: 'domcontentloaded' });
    const nodeSelector = `[data-id="${node.id}"]`;
    await page.waitForSelector(nodeSelector, { visible: true });
    await page.click(nodeSelector);
    await page.waitForSelector(picker, { visible: true });
    await page.click(picker);
  }
  await openPicker();
  assert.equal(await page.$(codex), null);
  const captures = browserTestConfig.screenshots;
  if (captures) await page.screenshot({ path: path.join(captures, 'codex-image-before.png') });
  available = true;
  await openPicker();
  await page.waitForSelector(codex, { visible: true });
  if (captures) await page.screenshot({ path: path.join(captures, 'codex-image-after.png') });
  const save = page.waitForResponse(response => response.ok() && response.request().method() === 'PUT' &&
    new URL(response.url()).pathname === `/api/projects/${project.id}/canvases/${canvas.id}`);
  await page.click(codex);
  await save;
  await page.waitForFunction(() => {
    const button = document.querySelector<HTMLButtonElement>('[data-testid="dock-run-btn"]');
    return button && !button.disabled;
  });
  const { nodes: [saved] } = await handle.store.getCanvas(project.id, canvas.id);
  assert.equal(saved.data.model, CODEX_IMAGE_MODEL_ID);
  assert.equal(saved.data.providerId, CODEX_IMAGE_PROVIDER_ID);
});
