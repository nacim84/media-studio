import type { LocalAgentInfo } from './types.ts';

export const LOCAL_CODING_AGENT_PROVIDER_ID = 'local-agent';
export const LOCAL_CODING_AGENT_MODEL_PREFIX = 'local-agent/';
export const LOCAL_SFX_MODEL_ID = 'local:sfx';
export const LOCAL_SFX_PROVIDER_ID = 'local-sfx';
export const CODEX_IMAGE_MODEL_ID = 'codex:image';
export const CODEX_IMAGE_PROVIDER_ID = 'codex-image';
export const CODEX_VIDEO_MODEL_ID = 'codex:video';
export const CODEX_VIDEO_PROVIDER_ID = 'codex-video';
export const ASTRA_IMAGE_MODEL_ID = 'codex:astra-image';
export const ASTRA_IMAGE_PROVIDER_ID = 'codex-astra-image';
export const ASTRA_SCENE_MODEL_ID = 'codex:astra-scene';
export const ASTRA_SCENE_PROVIDER_ID = 'codex-astra-scene';
export const ASTRA_SCENE_SPEC = { duration: 5, resolution: '360p', aspectRatio: '16:9', width: 640, height: 360, fps: 24 } as const;
export const CODEX_VIDEO_MODES = ['image-to-video', 'video-to-video'] as const;

export function codexMediaProvider(id: string, modality: string) {
  if (modality === 'image') {
    if (id === CODEX_IMAGE_MODEL_ID) return CODEX_IMAGE_PROVIDER_ID;
    if (id === ASTRA_IMAGE_MODEL_ID) return ASTRA_IMAGE_PROVIDER_ID;
  }
  if (modality === 'video') {
    if (id === CODEX_VIDEO_MODEL_ID) return CODEX_VIDEO_PROVIDER_ID;
    if (id === ASTRA_SCENE_MODEL_ID) return ASTRA_SCENE_PROVIDER_ID;
  }
  return undefined;
}

export function isCanvasOnlyModel(id: string) {
  return id === LOCAL_SFX_MODEL_ID || isCodexMediaModel(id);
}

export function isCodexMediaModel(id: string) {
  return Boolean(codexMediaProvider(id, 'image') || codexMediaProvider(id, 'video'));
}

/**
 * Local agents whose CLI adapters cannot enforce read-only / plan execution
 * (e.g. Aider uses `--yes-always` for file edits; custom CLI templates can
 * pass arbitrary flags) are excluded from canvas text-node execution.
 */
const UNSUPPORTED_LOCAL_NODE_TEXT_AGENT_IDS = new Set(['aider']);

export function isLocalCodingAgentIdSupportedForNodeText(
  agentId: string,
  agent?: Pick<LocalAgentInfo, 'isCustom'>,
): boolean {
  const normalized = agentId.trim().toLowerCase();
  if (!normalized || normalized === 'opentv-native') return false;
  if (agent?.isCustom) return false;
  if (UNSUPPORTED_LOCAL_NODE_TEXT_AGENT_IDS.has(normalized)) return false;
  return true;
}

export function isLocalCodingAgentSupportedForNodeText(
  agent: Pick<LocalAgentInfo, 'id' | 'installed' | 'isCustom'>,
): boolean {
  return Boolean(agent?.installed) && isLocalCodingAgentIdSupportedForNodeText(agent.id, agent);
}

export function buildLocalCodingAgentModelId(agentId: string): string {
  const cleaned = agentId.trim();
  if (!cleaned) return '';
  if (cleaned.startsWith(LOCAL_CODING_AGENT_MODEL_PREFIX)) return cleaned;
  return `${LOCAL_CODING_AGENT_MODEL_PREFIX}${cleaned}`;
}

export function parseLocalCodingAgentId(
  modelId?: string | null,
  providerId?: string | null,
): string | undefined {
  const rawModel = (modelId ?? '').trim();
  if (rawModel.startsWith(LOCAL_CODING_AGENT_MODEL_PREFIX)) {
    const id = rawModel.slice(LOCAL_CODING_AGENT_MODEL_PREFIX.length).trim();
    return id || undefined;
  }
  if ((providerId ?? '').trim() === LOCAL_CODING_AGENT_PROVIDER_ID && rawModel) {
    return rawModel;
  }
  return undefined;
}

export function isLocalCodingAgentModel(
  modelId?: string | null,
  providerId?: string | null,
): boolean {
  return Boolean(parseLocalCodingAgentId(modelId, providerId));
}
