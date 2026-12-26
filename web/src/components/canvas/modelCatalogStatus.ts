import { CODEX_IMAGE_PROVIDER_ID } from '../../../../shared/local-agent-models.ts';
import { isModelAvailable } from '../../../../shared/model-capabilities.ts';
import { normalizeImageMode } from '../../../../shared/node-validation.ts';
import type { ModelCatalogWarning, ModelDescriptor, ModelModality } from '../../../../shared/types.ts';
import { getTranslations, type Locale } from '../../i18n/index.ts';
import type { NodeModelAvailability } from './nodeModelAvailability.ts';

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

export function codexImageAvailability(
  model: ModelDescriptor | undefined, mode: string | undefined, catalogState: CatalogAvailabilityState, locale: Locale = 'en-US',
): NodeModelAvailability {
  const copy = getTranslations(locale).codexImage;
  if (normalizeImageMode(mode, model?.id) !== 'text-to-image') {
    return { ready: false, catalogState: 'ready', kind: 'model_disabled', reason: copy.textOnly };
  }
  if (model?.providerId === CODEX_IMAGE_PROVIDER_ID && isModelAvailable(model)) {
    return { ready: true, catalogState: 'ready' };
  }
  return { ready: false, catalogState, kind: 'model_disabled', reason: model?.unavailableReason ?? copy.unavailable };
}
