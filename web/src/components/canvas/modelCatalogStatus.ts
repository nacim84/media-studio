import { ASTRA_SCENE_MODEL_ID, ASTRA_SCENE_PROVIDER_ID, CODEX_IMAGE_MODEL_ID, CODEX_IMAGE_PROVIDER_ID, CODEX_VIDEO_MODES, CODEX_VIDEO_PROVIDER_ID } from '../../../../shared/local-agent-models.ts';
import { isModelAvailable } from '../../../../shared/model-capabilities.ts';
import { normalizeImageMode, resolveCanvasVideoMode, validateCanvasNodeInputs } from '../../../../shared/node-validation.ts';
import type { ModelCatalogWarning, ModelModality } from '../../../../shared/types.ts';
import { getTranslations } from '../../i18n/index.ts';
import type { EvaluateNodeModelAvailabilityInput, NodeModelAvailability } from './nodeModelAvailability.ts';

export type CatalogLoadStatus = 'idle' | 'loading' | 'ready' | 'error';
export type CatalogAvailabilityState = 'loading' | 'error' | 'ready';

export function resolveAccountCatalogState({ modelsLoaded, modelsStatus, modelWarnings, modality }: {
  modelsLoaded: boolean;
  modelsStatus?: CatalogLoadStatus;
  modelWarnings: readonly ModelCatalogWarning[];
  modality: ModelModality;
}): CatalogAvailabilityState {
  if (modelsStatus === 'error') return 'error';
  if (modelsStatus === 'loading' || !modelsLoaded) return 'loading';
  const hasFailureWarning = modelWarnings.some((warning) => {
    if (warning.providerId && warning.providerId !== 'opendesign-account') return false;
    return modality === 'text'
      ? warning.code === 'text_catalog_failed' || warning.code === 'missing_runtime_key'
      : warning.code === 'media_catalog_failed';
  });
  return hasFailureWarning ? 'error' : 'ready';
}

function codexImageAvailability(
  { node, currentModel, canvas, plannedNodeIds, locale = 'en-US' }: EvaluateNodeModelAvailabilityInput,
  catalogState: CatalogAvailabilityState,
): NodeModelAvailability {
  const copy = getTranslations(locale).codexImage;
  if (normalizeImageMode(node.data.mode, currentModel?.id) !== 'text-to-image') {
    return { ready: false, catalogState: 'ready', kind: 'model_disabled', reason: copy.textOnly };
  }
  if (currentModel?.providerId !== CODEX_IMAGE_PROVIDER_ID || !isModelAvailable(currentModel)) {
    return { ready: false, catalogState, kind: 'model_disabled', reason: currentModel?.unavailableReason ?? copy.unavailable };
  }
  const issue = validateCanvasNodeInputs(canvas, node, { models: [currentModel], plannedUpstreamNodeIds: plannedNodeIds, locale });
  if (issue?.code === 'image_reference_model_conflict') {
    return { ready: false, catalogState: 'ready', kind: 'model_disabled', reason: issue.message };
  }
  return { ready: true, catalogState: 'ready' };
}

function codexVideoAvailability(
  { node, currentModel, canvas, modelId, locale = 'en-US' }: EvaluateNodeModelAvailabilityInput,
  catalogState: CatalogAvailabilityState,
): NodeModelAvailability {
  const astra = modelId === ASTRA_SCENE_MODEL_ID;
  const t = getTranslations(locale);
  const copy = astra ? t.astraScene : t.codexVideo;
  const mode = resolveCanvasVideoMode(canvas, node);
  if (astra ? mode !== 'text-to-video' : !CODEX_VIDEO_MODES.some(item => item === mode)) {
    return { ready: false, catalogState: 'ready', kind: 'model_disabled', reason: copy.inputMode };
  }
  if (currentModel?.providerId !== (astra ? ASTRA_SCENE_PROVIDER_ID : CODEX_VIDEO_PROVIDER_ID) || !isModelAvailable(currentModel)) {
    return { ready: false, catalogState, kind: 'model_disabled', reason: currentModel?.unavailableReason ?? copy.unavailable };
  }
  if (node.data.generateAudio) {
    return { ready: false, catalogState: 'ready', kind: 'model_disabled', reason: copy.silent };
  }
  if (astra) {
    const issue = validateCanvasNodeInputs(canvas, node, { models: [currentModel], locale });
    if (issue?.code === 'video_astra_scene_input') {
      return { ready: false, catalogState: 'ready', kind: 'model_disabled', reason: t.astraScene.spec };
    }
  }
  return { ready: true, catalogState: 'ready' };
}

export function codexMediaAvailability(input: EvaluateNodeModelAvailabilityInput, catalogState: CatalogAvailabilityState) {
  return input.modelId === CODEX_IMAGE_MODEL_ID ? codexImageAvailability(input, catalogState)
    : codexVideoAvailability(input, catalogState);
}
