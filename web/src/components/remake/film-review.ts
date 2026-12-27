import type { AdaptProductionSettings, CanvasEdge, CanvasNodeData } from '../../../../shared/types.ts';

import type { RemakeWorkspaceCopy } from '../../i18n/remake-workspace.ts';

export function reviewOptions(mode: string) {
  return { autoFilmReview: mode === 'review' || mode === 'retake', autoRetake: mode === 'retake' };
}

export function reviewNotice(settings: AdaptProductionSettings, copy: RemakeWorkspaceCopy) {
  if (!settings.autoFilmReview) return '';
  return copy.filmReviewCharge + (settings.autoRetake ? copy.autoRetakeCharge : copy.noAutomaticRetake);
}

export function supportsRevision(number: number, direct: boolean,
  data: Pick<CanvasNodeData, 'inputAssets' | 'mode'> | undefined, edges: CanvasEdge[], hasFrame: boolean) {
  if (!data || data.inputAssets?.length) return false;
  const inputs = edges.filter(e => e.target === 'adapt-shot-' + number + '-vid');
  return direct ? data.mode === 'text-to-video' && !inputs.length :
    hasFrame && (!data.mode || ['image-to-video', 'first-frame'].includes(data.mode)) &&
      inputs.length === 1 && inputs[0].source === 'adapt-shot-' + number + '-img' &&
      (!inputs[0].targetHandle || ['in', 'first_frame'].includes(inputs[0].targetHandle));
}

// A failed retake can leave the previous asset visible. Only use observations
// tied to the current completed take, including after switching take history.
export function currentObservation<T extends { assetId: string }>(
  data: Pick<CanvasNodeData, 'status' | 'stale' | 'outputAssets'> | undefined,
  observation: T | undefined,
): T | undefined {
  if (data?.status !== 'completed' || data.stale || !observation?.assetId ||
      data.outputAssets?.[0]?.id !== observation.assetId) return;
  return observation;
}

export function seekFilm(video: Pick<HTMLVideoElement, 'currentTime' | 'duration' | 'pause' | 'scrollIntoView'> | null, seconds: number) {
  if (!video || !Number.isFinite(seconds)) return;
  video.pause();
  const max = Number.isFinite(video.duration) ? video.duration : Infinity;
  video.currentTime = Math.max(0, Math.min(seconds, max));
  video.scrollIntoView({ block: 'center' });
}

export function revisionFromIssue(issue: { shotNumber?: number; suggestion: string; reason: string }, count: number) {
  const number = issue.shotNumber;
  if (!number || !Number.isInteger(number) || number < 1 || number > count) return;
  // The director's existing editable notes field accepts 300 characters.
  return { number, note: [issue.suggestion.trim(), issue.reason.trim()].filter(Boolean).join('\n').slice(0, 300) };
}
