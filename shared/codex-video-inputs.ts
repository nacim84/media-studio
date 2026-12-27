import { ASTRA_SCENE_MODEL_ID, ASTRA_SCENE_SPEC, CODEX_VIDEO_MODEL_ID } from './local-agent-models.ts';
import type { NormalizedVideoMode, ResolvedNodeValidationInput } from './node-validation.ts';

export function codexVideoInputIssue(input: ResolvedNodeValidationInput, mode: NormalizedVideoMode, prompt: string) {
  const { data } = input.node;
  const model = data.model?.trim();
  if (model === CODEX_VIDEO_MODEL_ID && (!prompt || data.generateAudio ||
    input.directImageCount + input.directVideoCount > 1 || input.hasExtraReference || input.directAudioCount > 0)) {
    return 'video_codex_edit_input';
  }
  if (model === ASTRA_SCENE_MODEL_ID && (mode !== 'text-to-video' || data.generateAudio ||
    input.directImageCount || input.directVideoCount || input.directAudioCount || input.hasExtraReference ||
    (data.batchCount ?? 1) !== 1 || (data.durationSec ?? ASTRA_SCENE_SPEC.duration) !== ASTRA_SCENE_SPEC.duration ||
    (data.resolution ?? ASTRA_SCENE_SPEC.resolution).toLowerCase() !== ASTRA_SCENE_SPEC.resolution ||
    (data.aspectRatio ?? ASTRA_SCENE_SPEC.aspectRatio) !== ASTRA_SCENE_SPEC.aspectRatio)) {
    return 'video_astra_scene_input';
  }
  return undefined;
}
