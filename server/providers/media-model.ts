import { isArkProvider } from '../../shared/compatible-provider.ts';
import { canonicalizeAudioRequest, canonicalizeImageMode, canonicalizeVideoMode, matchOpenDesignModel } from '../../shared/model-capabilities.ts';
import { DEFAULT_MODEL_BY_MODALITY, findCuratedModel } from '../../shared/model-presets.ts';
import type { ModelDescriptor, ModelModality, NodeType, ProviderConfig } from '../../shared/types.ts';
import type { ResolveModelContext } from './store.ts';

export function resolveDefaultAtlasModel(modality: ModelModality, context?: ResolveModelContext): string {
  if (modality === 'image') {
    const imageMode = canonicalizeImageMode(context?.mode);
    if (imageMode === 'upscale') return 'atlascloud/image-upscaler';
    if (imageMode === 'image-to-image' && context?.hasReferenceImages) {
      return 'google/nano-banana-3/edit';
    }
    return DEFAULT_MODEL_BY_MODALITY.image;
  }
  if (modality === 'video') {
    const videoMode = canonicalizeVideoMode(context?.mode);
    if (videoMode === 'lipsync') return 'veed/lipsync';
    if (videoMode === 'upscale') return 'atlascloud/video-upscaler';
    if (
      videoMode === 'video-extend' ||
      videoMode === 'video-to-video' ||
      (!videoMode && context?.hasVideoInput)
    ) {
      return 'alibaba/happywan/video-extend';
    }
    if (videoMode === 'first-last-frame' || (!videoMode && context?.hasLastFrame)) {
      return 'black-forest-labs/flux-3/first-last-frame-to-video';
    }
    if (videoMode === 'reference-to-video') {
      return 'minimax/h3-fast/reference-to-video';
    }
    if (videoMode === 'text-to-video') {
      return 'minimax/h3-developer/text-to-video';
    }
    if (videoMode === 'image-to-video' || (!videoMode && context?.hasFirstFrame)) {
      return DEFAULT_MODEL_BY_MODALITY.video;
    }
    return context ? 'minimax/h3-developer/text-to-video' : DEFAULT_MODEL_BY_MODALITY.video;
  }
  if (modality === 'audio') {
    const audioMode = canonicalizeAudioRequest(context?.mode, context?.audioTrackKind);
    if (audioMode === 'text-to-music') {
      return 'minimax/music-3.0';
    }
    if (audioMode === 'text-to-sfx') {
      return 'elevenlabs/sfx-v3/text-to-sound-effects';
    }
    return DEFAULT_MODEL_BY_MODALITY.audio;
  }
  return DEFAULT_MODEL_BY_MODALITY.text;
}

export function modalityForNodeType(nodeType: NodeType): ModelModality | null {
  if (nodeType === 'image') return 'image';
  if (nodeType === 'video') return 'video';
  if (nodeType === 'audio') return 'audio';
  if (nodeType === 'text' || nodeType === 'script' || nodeType === 'director') return 'text';
  return null;
}

export interface MediaRequest {
  model: string;
  providerId?: string;
  prefix?: string;
}

export function mediaRequest(providers: ProviderConfig[], modality: string, model?: string, providerId?: string): MediaRequest | undefined {
  const compatible = (id: string) => isArkProvider(id, '') || providers.some(p => p.kind === 'openai-compatible' && p.id === id);
  const raw = typeof model === 'string' ? model.trim() : '';
  if (!raw && !(modality === 'audio' && providerId && compatible(providerId))) return;
  const slash = raw.indexOf('/');
  const first = slash > 0 ? raw.slice(0, slash) : '';
  const prefix = first && compatible(first) ? first : undefined;
  if (!providerId || !compatible(providerId)) {
    if (providerId && providerId !== 'atlascloud' && providerId !== 'opendesign-account' && !prefix) return;
    if (findCuratedModel(raw)?.modality === modality || /^(local\/|opendesign:|fal:|wavespeed:)/.test(raw)) return;
  }
  return { model: raw, providerId, prefix };
}

export function matchMedia(models: ModelDescriptor[], modality: string, request: MediaRequest, incomplete = false, account: ModelDescriptor[] = []) {
  const { model, providerId, prefix } = request;
  if (!providerId && incomplete) return { model, providerId, entry: undefined, conflict: false };
  const candidates = models.filter(entry => entry.modality === modality && (!providerId || entry.providerId === providerId));
  const exact = candidates.filter(entry => entry.id === model);
  if (!exact.length && prefix && !models.some(item => item.id === model && (!providerId || item.providerId === providerId))) {
    const bare = model.slice(prefix.length + 1);
    const entry = candidates.find(item => item.providerId === prefix && item.id === bare);
    return { entry, model: bare, providerId: prefix, conflict: !bare || Boolean(providerId && providerId !== prefix) };
  }
  const matches = exact.length ? exact : candidates.filter(entry => entry.aliases?.some(alias => alias.toLowerCase() === model.toLowerCase()));
  let entry = matches.length === 1 ? matches[0] : undefined;
  if (!matches.length && !prefix && account.length) {
    entry = account.find(item => item.modality === modality && item.id === `opendesign:${model}`);
    if (!entry && modality === 'audio' && model === 'elevenlabs/v3/text-to-speech') {
      entry = matchOpenDesignModel(model, model, modality, account);
    }
  }
  return { entry, model: entry?.id ?? model, providerId: entry?.providerId ?? providerId, conflict: false };
}

export function missingMediaModel(providerId: string | undefined, modality: string, model: string) {
  const provider = providerId ? `Provider "${providerId}"` : 'The current catalog';
  if (modality === 'audio') return `${provider} has no available TTS model${model ? ` for "${model}"` : ''}. 当前渠道无法合成此配音，请选择支持 TTS 的可用模型。`;
  return `${provider} does not support ${modality} model "${model}". 请在对应渠道中选择可用模型。`;
}
