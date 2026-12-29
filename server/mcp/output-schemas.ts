import { z } from "zod";

export const providerKindSchema = z.enum([
  'opendesign-account', 'atlascloud', 'openai-compatible', 'fal', 'wavespeed', 'local-video', 'local-agent', 'runway', 'imagineart',
]);

const outputNodeType = z.enum([
  "text",
  "script",
  "image",
  "video",
  "director",
  "editor",
  "audio",
  "stage3d",
]);
const aspectRatio = z.enum([
  "auto",
  "9:16",
  "16:9",
  "1:1",
  "4:3",
  "3:4",
  "3:2",
  "2:3",
  "21:9",
  "2.39:1",
]);
const jsonObject = z.record(z.string().max(128), z.unknown());
const nullableString = z.union([z.string(), z.null()]);
const result = (schema: z.ZodTypeAny) => schema;
const obj = (shape: z.ZodRawShape) => z.object(shape).strict();
const nodeData = z
  .object({
    label: z.string(),
    nodeType: outputNodeType,
    status: z.enum([
      "idle",
      "waiting",
      "queued",
      "running",
      "completed",
      "error",
    ]),
  })
  .catchall(z.unknown());
const edge = obj({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  sourceHandle: z.union([z.string(), z.null()]).optional(),
  targetHandle: z.union([z.string(), z.null()]).optional(),
  animated: z.boolean().optional(),
  label: z.string().optional(),
});
const node = obj({
  id: z.string(),
  type: outputNodeType,
  position: obj({ x: z.number(), y: z.number() }),
  width: z.number().optional(),
  height: z.number().optional(),
  data: nodeData,
});
const canvasRef = obj({
  agentSourceCanvasId: z.string().optional(),
  id: z.string(),
  name: z.string(),
  file: z.string(),
  order: z.number(),
  nodeCount: z.number().optional(),
  updatedAt: z.string(),
});
const canvasGroup = obj({
  id: z.string(), name: z.string(), color: z.string(), nodeIds: z.array(z.string()),
  padding: obj({ left: z.number(), top: z.number(), right: z.number(), bottom: z.number() }).optional(),
});
const canvas = obj({
  groups: z.array(canvasGroup).optional(),
  schemaVersion: z.number().optional(),
  id: z.string(),
  projectId: z.string(),
  name: z.string(),
  nodes: z.array(node),
  edges: z.array(edge),
  viewport: obj({ x: z.number(), y: z.number(), zoom: z.number() }).optional(),
  consistencyLock: jsonObject.optional(),
  revision: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const project = obj({
  videoOrders: z.array(jsonObject).optional(),
  schemaVersion: z.number().optional(),
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  kind: z.enum(["short-drama", "comic-drama", "video", "custom"]),
  rootDir: z.string(),
  linkedExternal: z.boolean().optional(),
  aspectRatio,
  activeCanvasId: z.string(),
  canvases: z.array(canvasRef),
  coverAssetPath: z.string().optional(),
  totalCostUsd: z.number(),
  archivedTakeUsage: z.array(jsonObject).optional(),
  entities: z
    .array(
      obj({
        id: z.string(),
        name: z.string(),
        kind: z.enum(["character", "scene", "prop"]),
        description: z.string(),
        visualPrompt: z.string(),
        voiceId: z.string().optional(),
        refAssetPath: z.string().optional(),
        refNodeId: z.string().optional(),
      }),
    )
    .optional(),
  tags: z.array(z.string()).optional(),
  adaptationMeta: jsonObject.optional(),
  sourceTemplateId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const asset = obj({
  imageOrigin: obj({
    model: z.string(),
    providerId: z.string().optional(),
    mode: z.enum([
      "text-to-image",
      "image-to-image",
      "upscale",
      "extracted-frame",
    ]),
  }).optional(),
  id: z.string(),
  relativePath: z.string(),
  sourceProjectId: z.string().optional(),
  url: z.string().optional(),
  kind: z.enum(["image", "video", "audio", "script", "model3d", "other"]),
  category: z
    .enum([
      "character",
      "scene",
      "item",
      "image",
      "video",
      "final",
      "audio",
      "script",
      "model3d",
      "other",
    ])
    .optional(),
  role: z
    .enum([
      "first_frame",
      "end_frame",
      "reference",
      "character",
      "scene",
      "clip",
      "final",
      "voiceover",
      "bgm",
      "sfx",
      "output",
    ])
    .optional(),
  mimeType: z.string().optional(),
  name: z.string(),
  width: z.number().optional(),
  height: z.number().optional(),
  durationSec: z.number().optional(),
  sizeBytes: z.number().optional(),
  createdAt: z.string(),
  sha256: z.string().optional(),
  projectId: z.string().optional(),
  projectName: z.string().optional(),
  canvasId: z.string().optional(),
  nodeId: z.string().optional(),
  model: z.string().optional(),
  prompt: z.string().optional(),
  source: z.enum(["generated", "uploaded", "local"]).optional(),
});
const blockedNode = obj({
  nodeId: z.string(),
  label: z.string(),
  modality: z.enum(["text", "image", "video", "audio"]),
  reason: z.string(),
});
const canvasRevision = z.string().optional();
const studioUrl = z.string().optional();
const job = obj({
  batchWarning: z.number().optional(),
  nodeFailures: z.array(obj({
    nodeId: z.string(), reason: z.enum(['network', 'policy', 'balance', 'input', 'order', 'skipped', 'other']),
    jobId: z.string().optional(), batchWarning: z.number().optional(), taskId: z.string().optional(),
  })).optional(),
  errorCode: z.literal('input_image_rejected').optional(),
  retryable: z.literal(false).optional(),
  workflowJobId: z.string().optional(),
  videoDispatch: jsonObject.optional(),
  videoTask: jsonObject.optional(),
  seq: z.number().optional(),
  queueAhead: z.number().optional(),
  queueReason: z.enum(["video_slot", "workflow"]).optional(),
  runningStartedAt: z.string().optional(),
  cancelledSummary: obj({
    cancelledQueued: z.number(),
    stoppedDispatched: z.number(),
  }).optional(),
  id: z.string(),
  projectId: z.string(),
  canvasId: z.string(),
  nodeId: z.string().optional(),
  kind: z.enum([
    "node",
    "workflow",
    "stitch",
    "director",
    "extract-entities",
    "export",
    "import",
    "template-project",
    "template-canvas",
    "asset-copy",
    "asset-upload",
    "sculta-build",
    "sculta-render",
    "agent-compact",
    "agent-message",
  ]),
  cancellable: z.boolean().optional(),
  status: z.enum([
    "queued",
    "running",
    "waiting",
    "completed",
    "error",
    "cancelled",
  ]),
  progress: z.number(),
  message: z.string().optional(),
  startedAt: z.string(),
  finishedAt: z.string().optional(),
  totalCostUsd: z.number().optional(),
  error: z.string().optional(),
});
const model = obj({
  id: z.string(),
  name: z.string(),
  displayName: z.string(),
  providerId: z.string(),
  providerKind: providerKindSchema,
  compatible: jsonObject.optional(),
  modality: z.enum(["text", "image", "video", "audio"]),
  categories: z.array(z.string()),
  description: z.string().optional(),
  costTier: z.enum(["budget-10x", "standard", "flagship"]),
  priceUsd: z.number().optional(),
  priceUsdByResolution: z.record(z.string().max(128), z.number()).optional(),
  priceUnit: z
    .enum(["image", "second", "1m-tokens", "request", "1k-chars", "character"])
    .optional(),
  priceLabel: z.string().optional(),
  supportedModes: z.array(z.string()).optional(),
  defaultParams: jsonObject.optional(),
  paramSpecs: z.array(jsonObject).optional(),
  capabilities: jsonObject.optional(),
  aliases: z.array(z.string()).optional(),
  estimatedSeconds: z.number().optional(),
  powerCost: z.number().optional(),
  supportsAudioOutput: z.boolean().optional(),
  supportsFirstLastFrame: z.boolean().optional(),
  supportsReferenceImages: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  featured: z.boolean().optional(),
  available: z.boolean().optional(),
  disabledReason: z.string().optional(),
  unavailableReason: z.string().optional(),
  inputContract: jsonObject.optional(),
});
const template = obj({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  kind: z.enum(["short-drama", "comic-drama", "video", "custom"]).optional(),
  aspectRatio,
  tags: z.array(z.string()),
  builtin: z.boolean().optional(),
  source: z.enum(["builtin", "repository", "prism", "custom"]).optional(),
  author: z.string().optional(),
  badge: z.string().optional(),
  estCost: z.string().optional(),
  nodeCount: z.number().optional(),
  canvasCount: z.number().optional(),
  coverImageUrl: z.string().optional(),
  previewVideoUrl: z.string().optional(),
  posterGradient: z.string().optional(),
  posterAccent: z.string().optional(),
  posterTag: z.string().optional(),
  creationPrompt: z.string().optional(),
  durationLabel: z.string().optional(),
  episodesLabel: z.string().optional(),
  sourceUrl: z.string().optional(),
  models: z.array(z.string()).optional(),
  beats: z.array(jsonObject).optional(),
  groups: z.array(canvasGroup).optional(),
  workflowMode: z.enum(["canvas", "agent-remix"]).optional(),
  featured: z.boolean().optional(),
  bundleUrl: z.string().optional(),
  bundleSha256: z.string().optional(),
  bundleBytes: z.number().optional(),
  publicationId: z.string().optional(),
  i18n: jsonObject.optional(),
  nodes: z.array(jsonObject),
  edges: z.array(jsonObject),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});
const canvasOutput = result(obj({ canvas }));

export const HTTP_NODE_OUTPUT = obj({ canvasRevision, node: node.optional(), job, jobId: z.string().optional(), canvasId: z.string(), studioUrl });

const canvasValidationItem = obj({
  severity: z.enum(['error', 'warning']),
  code: z.string(), message: z.string(),
  nodeId: z.string().optional(), nodeIds: z.array(z.string()).optional(), nodeType: outputNodeType.optional(),
  edgeId: z.string().optional(), mode: z.string().optional(), relativePath: z.string().optional(),
  modelId: z.string().optional(), providerId: z.string().optional(),
});

export const MCP_OUTPUT_SCHEMAS: Record<string, z.ZodTypeAny> = {
  opentv_validate_canvas: obj({
    valid: z.boolean(), projectId: z.string(), canvasId: z.string(), canvasRevision,
    summary: obj({ totalNodes: z.number(), executableNodes: z.number(), sourceNodes: z.number(),
      totalEdges: z.number(), errorCount: z.number(), warningCount: z.number() }),
    executionLevels: z.array(z.array(z.string())),
    issues: z.array(canvasValidationItem), warnings: z.array(canvasValidationItem),
  }),
  opentv_list_projects: result(
    obj({
      projects: z.array(project),
      totalCount: z.number().int().nonnegative(),
    }),
  ),
  opentv_create_project: result(obj({ project, canvas, studioUrl })),
  opentv_open_project: result(obj({ project, canvas, studioUrl })),
  opentv_export_project: result(
    obj({
      projectId: z.string(),
      filename: z.string(),
      relativePath: z.string().optional(),
      outputPath: z.string().optional(),
      sizeBytes: z.number().int().nonnegative(),
    }),
  ),
  opentv_list_canvases: result(
    obj({ projectId: z.string(), canvases: z.array(canvasRef) }),
  ),
  opentv_create_canvas: canvasOutput,
  opentv_get_canvas: result(obj({ canvas, canvasRevision })),
  opentv_get_node: result(
    obj({
      node,
      incomingEdges: z.array(edge),
      outgoingEdges: z.array(edge),
      takeCount: z.number().int(),
      activeTakeIndex: z.number().int().optional(),
      canvasId: z.string(),
      canvasRevision,
    }),
  ),
  opentv_add_node: result(
    obj({
      node,
      canvasId: z.string(),
      canvasRevision,
      nodeCount: z.number().int(),
      blockedNodes: z.array(blockedNode).optional(),
    }),
  ),
  opentv_update_node: result(
    obj({ node, canvasId: z.string(), canvasRevision }),
  ),
  opentv_delete_node: result(
    obj({
      ok: z.literal(true),
      deletedNodeId: z.string(),
      canvasId: z.string(),
      canvasRevision,
      nodeCount: z.number().int(),
      edgeCount: z.number().int(),
    }),
  ),
  opentv_connect_nodes: result(
    obj({
      edge,
      canvasId: z.string(),
      canvasRevision,
      edgeCount: z.number().int(),
    }),
  ),
  opentv_disconnect_nodes: result(
    obj({
      ok: z.literal(true),
      canvasId: z.string(),
      canvasRevision,
      edgeCount: z.number().int(),
    }),
  ),
  opentv_batch_build_workflow: result(
    obj({
      canvas,
      canvasRevision,
      addedNodeCount: z.number().int(),
      addedEdgeCount: z.number().int(),
      addedNodes: z.array(node),
      blockedNodes: z.array(blockedNode).optional(),
      addedEdges: z.array(edge),
      idMap: z.record(z.string().max(128), z.string()),
    }),
  ),
  opentv_run_node: result(
    obj({ canvasRevision, node, job, canvasId: z.string(), studioUrl }),
  ),
  opentv_run_workflow: result(obj({ job, canvas, studioUrl })),
  opentv_list_models: result(
    obj({
      models: z.array(model),
      totalCount: z.number().int(),
      availableCount: z.number().int(),
      unavailableCount: z.number().int(),
      reason: z.string().optional(),
    }),
  ),
  opentv_list_assets: result(
    obj({
      projectId: z.string(),
      assets: z.array(asset),
      totalCount: z.number().int(),
    }),
  ),
  opentv_import_asset: result(
    obj({
      ok: z.literal(true),
      projectId: z.string(),
      asset,
      canvasId: z.string().optional(),
      canvasRevision,
      node: node.optional(),
    }),
  ),
  opentv_analyze_reference: result(
    obj({
      ok: z.literal(true),
      projectId: z.string(),
      canvasId: z.string(),
      aspectRatio,
      width: z.number(),
      height: z.number(),
      durationSec: z.number(),
      hasAudio: z.boolean(),
      trimRange: obj({ startSec: z.number(), endSec: z.number() }),
      sourceVideo: obj({ relativePath: z.string(), absolutePath: z.string() }),
      audioTrack: z.union([
        obj({ relativePath: z.string(), absolutePath: z.string() }),
        z.null(),
      ]),
      manifestPath: z.string(),
      shotCount: z.number().int(),
      shots: z.array(
        obj({
          index: z.number().int(),
          startSec: z.number(),
          endSec: z.number(),
          durationSec: z.number(),
          frameRelativePath: z.string(),
          frameAbsolutePath: z.string(),
        }),
      ),
      nextStepHint: z.string(),
    }),
  ),
  opentv_inspect_media: result(
    obj({
      ok: z.boolean(),
      projectId: z.string().optional(),
      canvasId: z.string().optional(),
      nodeId: z.string().optional(),
      assetCount: z.number().int().optional(),
      allPlayable: z.boolean().optional(),
      assets: z.array(jsonObject).optional(),
      filePath: z.string().optional(),
      relativePath: z.string().optional(),
      sizeBytes: z.number().optional(),
      probe: jsonObject.nullable().optional(),
      probeError: z.string().optional(),
      checks: jsonObject.optional(),
    }),
  ),
  opentv_stitch_video: result(obj({ asset, stitch: jsonObject })),
  opentv_extract_entities: result(
    obj({
      entities: z.array(jsonObject),
      canvasRevision,
      project,
      canvasId: z.string().optional(),
      createdNodes: z.array(node).optional(),
    }),
  ),
  opentv_list_templates: result(
    obj({ templates: z.array(template), totalCount: z.number().int() }),
  ),
  opentv_instantiate_template: result(
    obj({
      project: project.optional(),
      canvas,
      template,
      blockedNodes: z.array(blockedNode).optional(),
    }),
  ),
  opentv_get_job: result(
    obj({ found: z.boolean(), jobId: z.string(), job: job.nullable() }),
  ),
  opentv_list_jobs: result(
    obj({ jobs: z.array(job), totalCount: z.number().int() }),
  ),
  opentv_cancel_job: result(
    obj({
      ok: z.literal(true),
      jobId: z.string(),
      cancelled: z.boolean(),
      job: job.nullable().optional(),
    }),
  ),
  opentv_build_3d_sculta: result(
    obj({
      glbAsset: asset,
      previewAsset: asset,
      blueprintAsset: asset.nullable().optional(),
      durationMs: z.number(),
      lintSummary: jsonObject,
    }),
  ),
  opentv_render_3d_views: result(
    obj({ previewAsset: asset, durationMs: z.number() }),
  ),
  opentv_open_preview: result(
    obj({
      ok: z.literal(true),
      studioUrl,
      view: z.enum([
        "canvas",
        "projects",
        "assets",
        "plugins",
        "featured",
        "settings",
        "home",
      ]),
      projectId: z.string().optional(),
      canvasId: z.string().optional(),
      mode: z.enum(["in-place-sse", "desktop-focus", "os-browser", "url-only"]),
      activeClients: z.number().int(),
      hint: z.string().optional(),
    }),
  ),
  opentv_local_h3_status: result(
    obj({
      cancelled: z.boolean().optional(),
      startResult: jsonObject.optional(),
      localH3: jsonObject,
      launch: jsonObject,
      sculta: jsonObject,
    }),
  ),
  opentv_stage_update: result(
    obj({ canvasRevision, node, stage3d: jsonObject, created: z.boolean() }),
  ),
  opentv_adapt_analyze: result(
    obj({ analysis: jsonObject, reused: z.boolean() }),
  ),
  opentv_adapt_list_sources: result(
    obj({ sources: z.array(jsonObject), totalCount: z.number().int() }),
  ),
  opentv_adapt_get_source: result(
    obj({
      analysis: jsonObject,
      runs: z.array(jsonObject),
      activeRunId: nullableString,
      draft: jsonObject.nullable(),
      workflow: jsonObject.nullable(),
    }),
  ),
  opentv_adapt_draft_script: result(
    obj({ draft: jsonObject, duplicatedFromRunId: z.string().optional() }),
  ),
  opentv_adapt_build_workflow: result(obj({ workflow: jsonObject })),
  opentv_interactive_list: result(
    obj({ templates: z.array(jsonObject), stories: z.array(jsonObject) }),
  ),
  opentv_interactive_get: result(
    obj({ story: jsonObject, validation: jsonObject }),
  ),
  opentv_interactive_create: result(
    obj({ story: jsonObject, validation: jsonObject }),
  ),
  opentv_interactive_import_canvas: result(
    obj({
      story: jsonObject,
      validation: jsonObject,
      importedNodes: z.number().int(),
    }),
  ),
  opentv_interactive_save: result(
    obj({
      story: jsonObject,
      validation: jsonObject,
      relativePath: z.string().optional(),
      summary: jsonObject.optional(),
    }),
  ),
  opentv_interactive_validate: result(obj({ validation: jsonObject })),
  opentv_interactive_simulate: result(obj({ simulation: jsonObject })),
  opentv_interactive_export: result(
    obj({ relativePath: z.string(), summary: jsonObject }),
  ),
  opentv_read_tool_result: result(
    obj({
      callId: z.string(),
      offset: z.number().int(),
      text: z.string(),
      nextOffset: z.union([z.number().int(), z.null()]),
    }),
  ),
};
