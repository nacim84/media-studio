import { ASTRA_IMAGE_MODEL_ID, ASTRA_SCENE_MODEL_ID, ASTRA_SCENE_SPEC, CODEX_VIDEO_MODEL_ID } from './local-agent-models.ts';
import type { NormalizedVideoMode, ResolvedNodeValidationInput } from './node-validation.ts';

export const CODEX_VIDEO_DIMENSIONS: Readonly<Record<string, readonly [number, number]>> = {
  '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [720, 720],
};
export const CODEX_VIDEO_DURATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const ASTRA_DURATIONS = CODEX_VIDEO_DURATIONS.filter(seconds => seconds >= 3);
export const ASTRA_RESOLUTIONS = ['360p', '720p'];

export function astraSpec(ratio?: string, size?: string, seconds?: number) {
  const aspectRatio = ratio ?? ASTRA_SCENE_SPEC.aspectRatio;
  const resolution = size?.toLowerCase() ?? ASTRA_SCENE_SPEC.resolution;
  const duration = seconds ?? ASTRA_SCENE_SPEC.duration;
  if (!Object.hasOwn(CODEX_VIDEO_DIMENSIONS, aspectRatio) || !ASTRA_RESOLUTIONS.includes(resolution) ||
      !ASTRA_DURATIONS.includes(duration)) return undefined;
  const [width, height] = CODEX_VIDEO_DIMENSIONS[aspectRatio];
  const scale = resolution === '720p' ? 1 : 0.5;
  return { aspectRatio, resolution, duration, width: width * scale, height: height * scale, fps: ASTRA_SCENE_SPEC.fps };
}

function invalidSceneSpec(input: ResolvedNodeValidationInput) {
  const { data } = input.node;
  return input.directVideoCount || input.directAudioCount || input.hasExtraReference || (data.batchCount ?? 1) !== 1 ||
    !astraSpec(data.aspectRatio, data.resolution, input.node.type === 'video' ? data.durationSec : undefined);
}

export function codexImageInputIssue(input: ResolvedNodeValidationInput, mode: string) {
  return input.node.data.model?.trim() === ASTRA_IMAGE_MODEL_ID &&
    (mode !== 'text-to-image' || input.directImageCount > 0 || invalidSceneSpec(input));
}

export function codexVideoInputIssue(input: ResolvedNodeValidationInput, mode: NormalizedVideoMode, prompt: string) {
  const { data } = input.node;
  const model = data.model?.trim();
  if (model === CODEX_VIDEO_MODEL_ID && (!prompt || data.generateAudio ||
    input.directImageCount + input.directVideoCount > 1 || input.hasExtraReference || input.directAudioCount > 0)) {
    return 'video_codex_edit_input';
  }
  const sceneInput = mode === 'text-to-video' ? input.directImageCount === 0
    : mode === 'image-to-video' && input.directImageCount === 1 && input.hasDirectFirstFrame;
  if (model === ASTRA_SCENE_MODEL_ID && (!sceneInput || data.generateAudio || input.hasDirectLastFrame ||
    invalidSceneSpec(input))) {
    return 'video_astra_scene_input';
  }
  return undefined;
}
