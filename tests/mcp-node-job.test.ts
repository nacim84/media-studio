import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { callOpenTvMcpTool, createDefaultMcpDeps, listMcpToolSchemas, type McpToolResultPayload } from '../server/mcp/tools.ts';
import { handleMcpHttp } from '../server/mcp/http.ts';
import { HttpJobs } from '../server/workflows/http-jobs.ts';
import type { RunNodeOptions } from '../server/workflows/executor.ts';

test('HTTP MCP returns a queued ticket before runNode finishes, preserving guards, status and cancellation', { timeout: 5000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'opentv-mcp-node-job-'));
  const deps = createDefaultMcpDeps({ projectsRoot: dir, configPath: join(dir, 'config.json'), transport: 'http' });
  const jobs = new HttpJobs(deps.executor, { concurrency: 1 });
  t.after(async () => { await jobs.close(); await rm(dir, { recursive: true, force: true }); });
  const args = { projectId: 'p', canvasId: 'c', nodeId: 'n', expectedRevision: 'a'.repeat(64), idempotencyKey: 'key', returnJob: true };
  const call = async (name: string, input: object) => {
    const response = await handleMcpHttp(new Request('https://studio.test/mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }),
    }), { ...deps, store: deps.projectStore, hosted: true });
    assert.equal(response.status, 200);
    return ((await response.json()) as { result: McpToolResultPayload }).result;
  };
  const run = (options = args) => call('opentv_run_node', options);
  const start = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const execute = t.mock.method(deps.executor, 'runNode', async (p: string, c: string, n: string, opts: RunNodeOptions) => {
    start.resolve();
    assert.equal(opts.guarded, true);
    assert.equal(opts.expectedRevision, args.expectedRevision);
    assert.equal(opts.idempotencyKey, args.idempotencyKey);
    if (!opts.jobId) return { job: { id: 'sync' }, node: { id: n }, canvas: { id: c, projectId: p } };
    await finish.promise;
    return { job: { id: opts.jobId }, node: { id: n }, canvas: { id: c, projectId: p } };
  });
  assert.equal((await run()).isError, true);
  deps.jobs = jobs;
  const props = (enabled: boolean) => listMcpToolSchemas(false, enabled).find(tool => tool.name === 'opentv_run_node')!.inputSchema.properties as object;
  assert.ok('returnJob' in props(true));
  assert.ok(!('returnJob' in props(false)));
  const blocked = await callOpenTvMcpTool('opentv_run_node', args, { ...deps, canAccessProject: () => false });
  assert.equal(blocked.isError, true);
  const ticket = (await run()).structuredContent!;
  assert.equal(typeof ticket.jobId, 'string');
  assert.equal((ticket.job as { status: string }).status, 'queued');
  const read = async () => (await call('opentv_get_job', { jobId: ticket.jobId })).structuredContent!.job as { id: string; status: string };
  await start.promise;
  assert.equal((await read()).id, ticket.jobId);
  assert.equal((await run()).isError, true);
  assert.equal(execute.mock.callCount(), 1);
  finish.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await read()).status, 'completed');
  const sync = await run({ ...args, returnJob: false });
  assert.deepEqual(sync.structuredContent?.job, { id: 'sync' });
  assert.equal(sync.structuredContent?.jobId, undefined);
  assert.equal(execute.mock.callCount(), 2);
  const next = (await run()).structuredContent!;
  assert.ok(deps.executor.cancelJob(String(next.jobId)));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(deps.executor.getJob(String(next.jobId))?.status, 'cancelled');
  assert.equal(execute.mock.callCount(), 2);
});
