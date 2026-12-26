import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serverEntryOptions } from '../server/deployment.ts';

test('Dokploy single-user mode opts into hosted access without changing local defaults', async () => {
  const initialProxy = Promise.resolve();
  const hosted = serverEntryOptions({
    OPENTV_HOSTED_SINGLE_USER: '1',
    OPENTV_HOST: '0.0.0.0',
    OPENTV_PUBLIC_ORIGIN: 'https://studio.example.com',
  }, false, false, initialProxy);

  assert.equal(hosted.host, '0.0.0.0');
  assert.deepEqual(hosted.trustedOrigins, [
    'https://studio.example.com',
    'http://localhost:41730',
    'http://127.0.0.1:41730',
  ]);
  assert.equal(hosted.canAccessProject?.(new Request('https://studio.example.com'), 'project'), true);
  assert.equal(hosted.initialProxy, initialProxy);
  assert.equal(hosted.enableCodexImage, true);

  const local = serverEntryOptions({}, false, false, undefined);
  assert.equal(local.host, undefined);
  assert.equal(local.canAccessProject, undefined);
  assert.equal(local.trustedOrigins, undefined);
  assert.equal(local.enableCodexImage, true);
  assert.equal(serverEntryOptions({}, false, true, undefined).enableCodexImage, false);
  await local.initialProxy;
});
