import { z } from 'zod';
import type { RunNodeOptions } from '../workflows/executor.ts';
import { HTTP_NODE_OUTPUT } from './output-schemas.ts';
import type { McpDeps, McpToolDefinition } from './tools.ts';

export function withNodeTicket(tool: McpToolDefinition): McpToolDefinition {
  if (tool.name !== 'opentv_run_node') return tool;
  return {
    ...tool,
    inputShape: { ...tool.inputShape, returnJob: z.boolean().optional().describe('Return a queued jobId immediately. Follow it with opentv_get_job; do not repeat the run.') },
    outputSchema: HTTP_NODE_OUTPUT,
  };
}

export function runMcpNode(args: Record<string, any>, deps: McpDeps, canAccessProject: RunNodeOptions['canAccessProject']) {
  const projectId = String(args.projectId);
  const nodeId = String(args.nodeId);
  const options: RunNodeOptions = {
    ...(deps.turn?.executionOptions(nodeId) ?? {
      guarded: true,
      expectedRevision: args.expectedRevision,
      idempotencyKey: args.idempotencyKey,
      requiredProviderId: args.requiredProviderId,
    }),
    autoCreateWorkflow: args.autoCreateWorkflow,
    overrides: args.overrides,
    canAccessProject,
    locale: deps.locale, conversationKey: deps.conversationKey, externalMcp: !deps.turn,
    tracking: {
      ctx: deps.trackingContext,
      caller: deps.turn ? 'agent' : 'external_mcp',
      chatId: deps.turn?.chatId,
      turnId: deps.turn?.turnId,
      runScope: 'single_node',
    },
  };
  if (!args.returnJob) return deps.executor.runNode(projectId, args.canvasId, nodeId, { ...options, signal: deps.signal });
  if (!deps.jobs || deps.transport !== 'http' || deps.turn || deps.projectScope || !args.canvasId) {
    throw new Error('Node job submission requires standalone HTTP MCP and a canvas.');
  }
  const job = deps.jobs.submitNode(projectId, args.canvasId, nodeId, ({ jobId, signal }) =>
    deps.executor.runNode(projectId, args.canvasId, nodeId, { ...options, jobId, signal }));
  return { jobId: job.id, job, canvasId: job.canvasId };
}
