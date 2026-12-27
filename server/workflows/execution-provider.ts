import { atlasUpscalerId } from '../../shared/atlas-upscaler.ts';
import { ASTRA_SCENE_MODEL_ID, ASTRA_SCENE_SPEC } from '../../shared/local-agent-models.ts';
import { NodeValidationError } from '../../shared/node-validation.ts';
import type { AspectRatio, CanvasNode, CanvasNodeData } from '../../shared/types.ts';
import type { ExecutionOptions } from './execution-guard.ts';

export function executionVideoSpec(data: CanvasNodeData, projectRatio?: AspectRatio) {
  const scene = data.model?.trim() === ASTRA_SCENE_MODEL_ID ? ASTRA_SCENE_SPEC : undefined;
  return {
    durationSec: data.durationSec ?? scene?.duration ?? 5,
    aspectRatio: data.aspectRatio ?? scene?.aspectRatio ?? projectRatio ?? '9:16',
    resolution: data.resolution ?? (atlasUpscalerId('video', data) ? undefined : scene?.resolution ?? '720p'),
  };
}

// Use the same provider for preflight and generation without mutating the stored node.
function hasPriorAtlasCloudTake(node: CanvasNode): boolean {
  if (node.data.providerId !== 'atlascloud') return false;
  if (node.data.model?.trim().startsWith('opendesign:')) return false;
  return Boolean(node.data.takeHistory?.some((take) => take.providerId === 'atlascloud'));
}

export function bindExecutionProvider(node: CanvasNode, options: ExecutionOptions) {
  const type = node.type;
  const isMedia = type === 'image' || type === 'video' || type === 'audio';
  let required = isMedia
    ? options.requiredProviderIds?.[type] ?? options.requiredProviderId
    : undefined;
  // Preserve explicit AtlasCloud BYOK billing boundary when a node already ran on AtlasCloud
  // so clearing the BYOK key blocks instead of silently switching to platform OpenDesign credits.
  if (!required && isMedia && hasPriorAtlasCloudTake(node)) {
    required = 'atlascloud';
  }
  const requiredProviderId = required === 'opendesign' ? 'opendesign-account' : required;
  if (requiredProviderId !== undefined && !requiredProviderId.trim()) {
    throw new NodeValidationError('An explicit provider ID cannot be empty.');
  }
  return {
    node: requiredProviderId ? { ...node, data: { ...node.data, providerId: requiredProviderId } } : node,
    requiredProviderId,
  };
}
