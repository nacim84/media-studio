import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../server/index.ts';

test('accepts hosted Streamable HTTP MCP clients and publishes MilBee-compatible schemas', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'opentv-hosted-mcp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const handle = await createServer({
    projectsDir: dir,
    configPath: path.join(dir, 'config.json'),
    enableWatcher: false,
    canAccessProject: () => true,
  });
  t.after(() => handle.close());

  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  const initialize = await handle.app.request('/mcp', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'milbee-mcp-connector', version: '0.1.0' } },
    }),
  });
  assert.equal(initialize.status, 200);
  const sessionId = initialize.headers.get('mcp-session-id');
  assert.ok(sessionId);

  const tools = await handle.app.request('/mcp', {
    method: 'POST',
    headers: { ...headers, 'Mcp-Session-Id': sessionId },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
  });
  assert.equal(tools.status, 200);
  const catalog = await tools.json() as { result: { tools: Array<{ inputSchema: { $schema?: string } }> } };
  assert.equal(catalog.result.tools[0].inputSchema.$schema, 'https://json-schema.org/draft/2020-12/schema');
});
