import { getTranslations } from '../../i18n/index';
import type { RemakeWorkspaceCopy } from '../../i18n/remake-workspace';
import shotNames from '@shared/shot-names.json';
import { formatProgress, progressKey } from '@/i18n/job-progress';
import { MediaThumbnail } from '@/components/common/MediaThumbnail';
import { InlineVideo } from '@/components/common/InlineVideo';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import AlertTriangle from 'open-design-ui/icons/alert-line';
import ArrowRight from 'open-design-ui/icons/arrow-right-line';
import Check from 'open-design-ui/icons/check-line';
import Copy from 'open-design-ui/icons/file-copy-line';
import Download from 'open-design-ui/icons/download-line';
import Film from 'open-design-ui/icons/film-line';
import ImageGenerate from 'open-design-ui/icons/image-ai-line';
import Loader2 from 'open-design-ui/icons/loader-4-line';
import Play from 'open-design-ui/icons/play-line';
import RefreshCw from 'open-design-ui/icons/refresh-line';
import Sparkles from 'open-design-ui/icons/sparkling-2-line';
import Square from 'open-design-ui/icons/stop-fill';
import VideoGenerate from 'open-design-ui/icons/video-on-ai-line';
import Volume2 from 'open-design-ui/icons/volume-up-line';
import Wand2 from 'open-design-ui/icons/magic-line';
import { Alert } from 'open-design-ui/alert';
import { Button } from 'open-design-ui/button';
import type { AdaptProductionConfig, AdaptWorkflowResult } from '@shared/remake-types';
import type { CanvasDocument, CanvasNode, StoryEntity } from '@shared/types';
import { audioModeLocked, editedPortraitRisk, readProduction, directVideoLocked, supportsDirectVideo } from '@shared/adapt-production';
import { episodeLimitWarning, planShotTiming } from '@shared/adapt-timing';
import { sanitizeUserErrorMessage } from '@shared/media-limit';
import { api, ApiError } from '../../api/client';
import { checkFrameChoice, frameReason, frameSnapshot, type FrameChoice, type QueuedFrame } from './frame-actions';
import { ProductionAccountError, productionScope } from './production-scope';
import { remakeApi, remakeErrorMessage } from '../../api/remake';
import { ElapsedTime, sourceClock } from './ElapsedTime';
import { currentObservation, hasRevisionFrame, reviewNotice, revisionFromIssue, seekFilm, shotPolicy, supportsRevision } from './film-review';
import { useI18n } from '../../store/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { isInputImageRejection } from '@shared/content-policy';
import { inputImageNotice } from '../../i18n/content-policy';
import { imagineArtFailure, formatUserError, adaptationMediaError, isContentSafetyError, isUpstreamIncomplete } from '../../utils/errorDisplay';
import { videoOrders } from '../../i18n/video-orders';
import { ProductionSettings, useProductionModels } from './ProductionSettings';
import { isActiveCanvasJob, saveStageProductionSettings, type ImageModelChoice, type StageFieldVersions, type StageSettingsUpdateMeta } from './stage-settings-sync';
import { usePendingStageImageSync } from './usePendingStageImageSync';
import { isNodeDone, nodePrimaryAssetUrl, ShotOrderChoice, shotRecoveries, switchedOrderError, switchedShotOrder, type ShotRecovery } from './ShotOrderChoice';

interface AdaptProductionStageProps {
  analysisId?: string;
  workflow: AdaptWorkflowResult;
  liveCast?: boolean;
  pendingImageChoice?: ImageModelChoice | null;
  getImageVersion?: () => number;
  getSettingsVersions?: () => StageFieldVersions;
  draftSyncError?: string | null; retryingDraftSync?: boolean; onRetryDraftSync?: () => void;
  onSettings: (next: AdaptProductionConfig, source?: 'init' | 'user' | 'sync', meta?: StageSettingsUpdateMeta) => void;
  copiedBrief: boolean;
  onOpenCanvas: () => void;
  onOpenStoryboard: () => void;
  onOpenDraft?: () => void;
  onCopyBrief: () => void;
  /** Back to the source's breakdown page to start another adaptation; this one stays as it is. */
  onAdaptAgain?: () => void;
}

const isNodeContentSafety = (text: string) => isContentSafetyError(text) || /safety|风控|违规/i.test(text);
export function humanizeNodeError(raw?: string): string {
  const locale = useAppStore.getState().locale;
  const { remakeWorkspace: copy } = getTranslations(locale);
  const zh = locale.startsWith('zh');
  if (!raw) return copy.thisShotDidNotGenerateRetry;
  if (imagineArtFailure(raw)) return formatUserError(raw, useAppStore.getState().locale);
  if (isInputImageRejection(raw)) return inputImageNotice[useAppStore.getState().locale];
  const mediaError = adaptationMediaError(raw, useAppStore.getState().locale);
  if (mediaError) return mediaError;
  const sanitized = sanitizeUserErrorMessage(raw, true);
  if (sanitized && sanitized !== raw) return sanitized;
  const lower = raw.toLowerCase();
  if (lower.includes('video submission and charge unknown') || raw.includes('视频提交和扣费状态未知')) {
    return copy.videoSubmissionUnknown;
  }
  if (lower.includes('still pending confirmation') || raw.includes('视频订单待确认')) {
    return copy.theVideoOrderIsUnconfirmedCheck;
  }
  if (lower.includes('video download failed after generation')) {
    return copy.videoDownloadFailed;
  }
  if (lower.includes('membership entitlement is temporarily unavailable')) return copy.theMembershipServiceWasTemporarilyUnavailable;
  if (lower.includes('unknown or unavailable model')) return copy.theCurrentModelIsUnavailableChoose;
  if (/tier_model_not_entitled|tier_limit_exceeded|plan does not include|套餐不含/.test(lower)) {
    return copy.yourPlanDoesNotIncludeThis;
  }
  if (raw.includes('模型与声音设置')) return zh ? raw : copy.theCurrentModelIsUnavailableChoose;
  if (lower.includes('server_busy')) return copy.theGenerationServiceIsBusyTry;
  if (lower.includes('provider_error')) return copy.theModelDidNotReturnAn;
  if (isUpstreamIncomplete(raw)) return copy.waitingForUpstreamAssets;
  if (isNodeContentSafety(lower)) {
    return copy.shotContentRejected;
  }
  if (/502|503|504|timeout|aborted|network|fetch failed|econnreset/i.test(lower)) {
    return copy.shotUpstreamTimeout;
  }
  if (/429|rate.?limit|quota|concurrency|排队/i.test(lower)) {
    return copy.theGenerationQueueIsBusyWait;
  }
  if (/audio|tts|voice/i.test(lower)) {
    return copy.dubbingFailedForThisShotRetry;
  }
  return zh ? copy.generationFailed(raw.slice(0, 90)) : copy.thisShotDidNotGenerateRetry;
}
function submissionError(copy: RemakeWorkspaceCopy, err: unknown) {
  if (err instanceof ProductionAccountError) return err.message;
  const switched = switchedOrderError(err);
  if (switched) return switched;
  if (err instanceof ApiError && (err.body as { code?: string } | null)?.code === 'account_changed') {
    void useAppStore.getState().refreshAccount(true);
    return copy.couldNotConfirmTheAccountAnd;
  }
  return humanizeNodeError(err instanceof Error ? err.message : undefined);
}

export function AdaptProductionStage({
  analysisId, workflow, liveCast = false, pendingImageChoice, getImageVersion, getSettingsVersions,
  draftSyncError, retryingDraftSync, onRetryDraftSync, onSettings, copiedBrief,
  onOpenCanvas, onOpenStoryboard, onOpenDraft, onCopyBrief, onAdaptAgain,
}: AdaptProductionStageProps) {
  const locale = useAppStore(s => s.locale);
  const catalog = useProductionModels();
  const { remakeWorkspace: copy, remake: { studio: t } } = useI18n();
  const issueKind = { picture: copy.visuals, motion: copy.motion, sound: copy.audio, story: copy.story };
  const pushToast = useAppStore((s) => s.pushToast);
  const displayedAccount = useAppStore(s => s.accountStatus);
  const resolveScope = async () => {
    const current = () => useAppStore.getState().accountStatus;
    const scope = await productionScope(displayedAccount, current, async () => {
      const store = useAppStore.getState();
      if (!store.bootstrapped) await store.bootstrap();
      return store.refreshAccount(false, { skipModels: true });
    }, copy);
    if (!mountedRef.current) throw new Error(copy.thisPageHasClosed);
    return scope;
  };

  const [canvas, setCanvas] = useState<CanvasDocument | null>(null);
  const [entities, setEntities] = useState<StoryEntity[]>();
  const { imageBlocked, needsRevision } = shotPolicy(canvas, entities, isNodeContentSafety);
  const [runningMode, setRunningMode] = useState<'idle' | 'preview' | 'full' | 'retry' | 'stitch'>('idle');
  const [serverRunning, setServerRunning] = useState(false);
  const [batchId, setBatchId] = useState<string>();
  const [frameQueue, setFrameQueue] = useState<QueuedFrame[]>([]);
  const [frameEdits, setFrameEdits] = useState<Record<string, string>>({});
  const [jobStarted, setJobStarted] = useState<number>();
  const [recoveries, setRecoveries] = useState<ShotRecovery[]>([]);
  const recovery = recoveries[0];
  const [retrieving, setRetrieving] = useState(false);
  const [nodeProgress, setNodeProgress] = useState<string>();
  const [reviewing, setReviewing] = useState<'frames' | 'film'>();
  const player = useRef<HTMLVideoElement>(null);
  const [busyNodeId, setBusyNodeId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [pendingRevision, setRevision] = useState<{
    number: number; note: string; generating?: boolean; filmAssetId?: string;
    proposal?: { summary: string; action: string; prompt: string }; error?: string;
  }>();
  const mountedRef = useRef(true);
  const callbacksRef = useRef({ onSettings, getImageVersion, getSettingsVersions });
  callbacksRef.current = { onSettings, getImageVersion, getSettingsVersions };
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  const refreshCanvas = useCallback(async () => {
    try {
      const [next, jobs] = await Promise.all([
        api.getCanvas(workflow.projectId, workflow.canvasId),
        api.listJobs(workflow.projectId).catch(() => []),
      ]);
      const project = next.consistencyLock?.locked ? (await api.getProject(workflow.projectId)).project : undefined;
      const activeJobs = jobs.filter((j) => isActiveCanvasJob(j, workflow.projectId, workflow.canvasId));
      const hasActiveJob = activeJobs.length > 0;
      if (mountedRef.current) {
        const starts = activeJobs.map(job => Date.parse(job.startedAt)).filter(Number.isFinite);
        setJobStarted(starts.length ? Math.min(...starts) : undefined);
        setEntities(project?.entities);
        setCanvas(next);
        setServerRunning(hasActiveJob);
        setBatchId(activeJobs.find(j => j.kind === 'workflow')?.id);
        const nodeJobs = activeJobs.filter(j => j.kind === 'node' && j.nodeId);
        const detail = nodeJobs.find(j => ['downloadVideo', 'retryVideo', 'retryImage', 'checkFrame'].includes(progressKey(j.message) ?? '')) ??
          nodeJobs.find(j => progressKey(j.message)?.startsWith('cloud'));
        const progressNode = detail && next.nodes.find(n => n.id === detail.nodeId);
        setNodeProgress(progressNode ? progressNode.data.label + ' · ' + formatProgress(detail?.message ?? '', useAppStore.getState().locale) : undefined);
        const reviewingFilm = activeJobs.some(j => ['film', 'reviewRetake'].includes(progressKey(j.message) ?? '') || /正在(?:审片|核对成片|回看成片)/.test(j.message ?? ''));
        const reviewingFrames = activeJobs.some(j => j.kind === 'workflow' && progressKey(j.message) === 'frames');
        setReviewing(reviewingFilm ? 'film' : reviewingFrames ? 'frames' : undefined);
      }
      return { canvas: next, hasActiveJob };
    } catch {
      return null;
    }
  }, [workflow.projectId, workflow.canvasId]);

  useEffect(() => {
    setCanvas(null);
    setStageError(null);
    setRunningMode('idle');
    setServerRunning(false);
    setNodeProgress(undefined);
    setRecoveries([]);
    setBatchId(undefined);
    setFrameQueue([]);
    setFrameEdits({});
    setReviewing(undefined);
    setBusyNodeId(null);
    void refreshCanvas().then((res) => {
      if (mountedRef.current && res?.canvas) callbacksRef.current.onSettings(readProduction(res.canvas.nodes), 'init');
    });
  }, [workflow.projectId, workflow.canvasId, refreshCanvas]);

  const hasRunningNode = useMemo(
    () => (canvas?.nodes ?? []).some((n) => n.data.status === 'running' || n.data.status === 'queued'),
    [canvas],
  );
  const isGenerating = runningMode !== 'idle' || busyNodeId !== null || serverRunning || hasRunningNode;
  const busy = isGenerating || savingSettings || retrieving || frameQueue.length > 0;

  // Keep unresolved cloud orders reachable from the studio after a cancelled
  // wait or an interrupted download. Never recover an old or superseded take.
  useEffect(() => {
    let current = true;
    setRecoveries([]);
    if (!canvas || isGenerating) return;
    const candidates = canvas.nodes.filter(n => n.type === 'video' && n.data.lastJobId &&
      (n.data.status === 'error' || n.data.status === 'idle' || n.data.status === 'waiting'));
    if (!candidates.length) return;
    void api.getProject(workflow.projectId).then(({ project }) => {
      if (!current) return;
      setRecoveries(shotRecoveries(project, workflow.canvasId, candidates));
    }).catch(() => {});
    return () => { current = false; };
  }, [canvas, isGenerating, workflow.projectId, workflow.canvasId]);

  const retrieveOriginal = async (orderId: string) => {
    if (busy) return;
    setRetrieving(true);
    setStageError(null);
    try {
      await resolveScope();
      const result = await api.recoverVideoOrder(workflow.projectId, orderId);
      await refreshCanvas();
      if (result.status === 'failed') {
        if (mountedRef.current) setStageError(result.code === 'input_image_rejected'
          ? inputImageNotice[useAppStore.getState().locale]
          : '云端确认原订单未完成，可重新拍摄这一镜。');
        return;
      }
      if (result.status !== 'saved') {
        const unconfirmed = result.waitTimedOut === 'needs_reconciliation' ? videoOrders[useAppStore.getState().locale].reconciling : undefined;
        if (mountedRef.current) pushToast(unconfirmed ?? copy.theOriginalOrderHasNotFinished, 'info');
        return;
      }
      if (mountedRef.current) pushToast(copy.theOriginalVideoWasRetrievedYou, 'success');
    } catch (error) {
      if (mountedRef.current) setStageError(error instanceof ApiError && error.status === 403
        ? copy.switchToTheAccountAndWorkspace : submissionError(copy, error));
    } finally {
      if (mountedRef.current) setRetrieving(false);
    }
  };

  useEffect(() => {
    if (!isGenerating) return;
    const timer = window.setInterval(() => {
      void refreshCanvas();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isGenerating, refreshCanvas]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, CanvasNode>();
    for (const node of canvas?.nodes ?? []) map.set(node.id, node);
    return map;
  }, [canvas]);

  const settings = readProduction(canvas?.nodes ?? []);
  const displaySettings = usePendingStageImageSync({
    canvas, settings, busy, cancelling, workflow, pendingImageChoice,
    videoModels: catalog.videoModel, voiceoverLabel: shotNames[locale].voiceover, mountedRef,
    onSyncStart: () => setSavingSettings(true), onSyncEnd: () => { if (mountedRef.current) setSavingSettings(false); },
    onCanvasUpdated: (doc) => setCanvas(doc), onSynced: (prod) => callbacksRef.current.onSettings(prod, 'sync'),
    onBusyDetected: () => { void refreshCanvas(); },
    onError: (err) => pushToast(remakeErrorMessage(err, t.openFailed), 'error'),
  });
  const direct = Boolean(settings.directVideo);
  const portraitRisk = editedPortraitRisk(settings.videoModel, liveCast, direct);
  const autoRisk = portraitRisk && settings.videoModelMode === 'auto';
  const denied = canvas?.nodes.filter(n => n.type === 'video' && n.data.status === 'error' &&
    n.data.errorCode === 'tier_limit_exceeded').map(n => n.data.model).filter((id): id is string => !!id);
  const activeModelDenied = Boolean(settings.videoModel && denied?.includes(settings.videoModel));
  const canSwitchSource = Boolean(canvas && !directVideoLocked(canvas.nodes));
  const directAvailable = supportsDirectVideo(catalog.videoModel.find(m => m.id === settings.videoModel));
  const prepNodes = useMemo(
    () => direct ? [] :
      (canvas?.nodes ?? []).filter(
        (n) => n.id.startsWith('adapt-char-') || n.id.startsWith('adapt-scene-'),
      ),
    [canvas, direct],
  );
  const shotCards = useMemo(
    () =>
      workflow.shots.map((shot, idx) => {
        const num = idx + 1;
        const imgNode = direct ? undefined : nodeMap.get(`adapt-shot-${num}-img`);
        const vidNode = nodeMap.get(`adapt-shot-${num}-vid`);
        const ttsNode = nodeMap.get(`adapt-shot-${num}-tts`);
        const review = vidNode?.data.adaptFrameReview;
        const paused = review?.status === 'hold' && vidNode?.data.status === 'error' && isNodeDone(imgNode);
        const held = paused && review.frameId === imgNode?.data.outputAssets?.[0]?.id;
        return { num, shot, imgNode, vidNode, ttsNode, held, redrawn: paused && !held };
      }),
    [workflow.shots, nodeMap, direct],
  );
  const canRevise = (num: number) => {
    const card = shotCards[num - 1];
    const script = nodeMap.get('adapt-script')?.data.scriptShots?.find(s => s.index === num && s.videoNodeId === card?.vidNode?.id);
    if (card?.vidNode && imageBlocked(card.vidNode)) return false;
    return Boolean(analysisId && workflow.runId && canvas && card && !card.held && !card.redrawn &&
      script && (script.dialogue ?? '').trim() === card.shot.dialogue.trim() &&
      supportsRevision(num, direct, card.vidNode?.data, canvas.edges, hasRevisionFrame(script, card.imgNode)));
  };
  const failedPrep = prepNodes.find(n => n.data.status === 'error');
  const pendingCheck = shotCards.find(c => c.held || c.redrawn);
  const blockedShot = shotCards.find(c => needsRevision(c.vidNode) || needsRevision(c.imgNode) || needsRevision(c.ttsNode));
  const editorNode = nodeMap.get('adapt-editor');
  const { videoModel: activeVideoModel, imageModel: activeImageModel, burnSubtitles: activeBurnSubtitles } = settings;
  const changeSettings = async (next: AdaptProductionConfig) => {
    if (busy || !canvas) return;
    setSavingSettings(true);
    try {
      const res = await saveStageProductionSettings({
        next, displayed: displaySettings, workflow, videoModels: catalog.videoModel, voiceoverLabel: shotNames[locale].voiceover,
        getImageVersion: () => callbacksRef.current.getImageVersion?.(),
        getSettingsVersions: () => callbacksRef.current.getSettingsVersions?.(),
        getCanvas: () => api.getCanvas(workflow.projectId, workflow.canvasId),
        saveCanvas: (doc) => api.saveCanvas(workflow.projectId, doc),
      });
      if (!res) return;
      callbacksRef.current.onSettings(res.applied, 'user', { ...res.meta, mounted: mountedRef.current });
      if (mountedRef.current) { setStageError(null); setCanvas(res.saved); }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : copy.couldNotSaveSettingsTryAgain, 'error');
      await refreshCanvas();
    } finally {
      if (mountedRef.current) setSavingSettings(false);
    }
  };

  const stats = useMemo(() => {
    const charNodes = prepNodes.filter((n) => n.id.startsWith('adapt-char-'));
    const sceneNodes = prepNodes.filter((n) => n.id.startsWith('adapt-scene-'));
    const charTotal = charNodes.length;
    const charDone = charNodes.filter(isNodeDone).length;
    const sceneTotal = sceneNodes.length;
    const sceneDone = sceneNodes.filter(isNodeDone).length;
    const prepTotal = prepNodes.length;
    const prepDone = prepNodes.filter(isNodeDone).length;
    const imgTotal = direct ? 0 : shotCards.length;
    const imgDone = shotCards.filter((s) => isNodeDone(s.imgNode)).length;
    const vidTotal = shotCards.length;
    const vidDone = shotCards.filter((s) => isNodeDone(s.vidNode)).length;
    const ttsNodes = shotCards.map((s) => s.ttsNode).filter((n): n is CanvasNode => Boolean(n));
    const ttsTotal = ttsNodes.length;
    const ttsDone = ttsNodes.filter(isNodeDone).length;
    const charRunning = charNodes.filter((n) => n.data.status === 'running').length;
    const sceneRunning = sceneNodes.filter((n) => n.data.status === 'running').length;
    const runningImgNums = shotCards.filter((s) => s.imgNode?.data.status === 'running').map((s) => s.num);
    const runningVidNums = shotCards.filter((s) => s.vidNode?.data.status === 'running').map((s) => s.num);
    const runningTtsNums = shotCards.filter((s) => s.ttsNode?.data.status === 'running').map((s) => s.num);
    const editorRunning = editorNode?.data.status === 'running';
    const editorDone = isNodeDone(editorNode) && !editorNode?.data.stale &&
      vidDone === vidTotal && ttsDone === ttsTotal;

    const failedNodes = [
      ...prepNodes.filter((n) => n.data.status === 'error'),
      ...shotCards.flatMap((s) =>
        [s.imgNode, s.vidNode, s.ttsNode].filter((n): n is CanvasNode => n?.data.status === 'error'),
      ),
      ...(editorNode?.data.status === 'error' && !(direct && isUpstreamIncomplete(editorNode.data.errorMessage, editorNode.data.errorCode)) ? [editorNode] : []),
    ];
    const failedShotNums = Array.from(
      new Set(
        shotCards
          .filter(
            (s) =>
              s.imgNode?.data.status === 'error' ||
              s.vidNode?.data.status === 'error' ||
              s.ttsNode?.data.status === 'error',
          )
          .map((s) => s.num),
      ),
    );
    const allUnits = prepTotal + imgTotal + vidTotal + ttsTotal + (editorNode ? 1 : 0);
    const doneUnits = prepDone + imgDone + vidDone + ttsDone + (editorDone ? 1 : 0);
    const percent = allUnits > 0 ? Math.round((doneUnits / allUnits) * 100) : 0;

    return {
      charTotal,
      charDone,
      charRunning,
      sceneTotal,
      sceneDone,
      sceneRunning,
      prepTotal,
      prepDone,
      imgTotal,
      imgDone,
      runningImgNums,
      vidTotal,
      vidDone,
      runningVidNums,
      ttsTotal,
      ttsDone,
      runningTtsNums,
      editorRunning,
      editorDone,
      failedNodes,
      failedShotNums,
      allUnits,
      doneUnits,
      percent,
    };
  }, [prepNodes, shotCards, editorNode, direct]);

  const finalVideoUrl = nodePrimaryAssetUrl(workflow.projectId, editorNode);
  const canStitchOnly = stats.vidDone > 0 && !stats.editorDone && !busy;
  const film = stats.editorDone ? currentObservation(editorNode?.data, editorNode?.data.adaptFilmReview) : undefined;
  const revision = !pendingRevision?.filmAssetId || pendingRevision.filmAssetId === film?.assetId
    ? pendingRevision : undefined;

  const collectPendingNodeIds = (limitShots?: number): string[] => {
    const ids: string[] = [];
    const targetShots = typeof limitShots === 'number' ? shotCards.slice(0, limitShots) : shotCards;
    const neededPrepIds = new Set<string>();

    if (typeof limitShots === 'number') {
      const charIndexById = new Map(workflow.characters.map((c, idx) => [c.id, `adapt-char-${idx + 1}`]));
      const sceneIndexById = new Map(workflow.scenes.map((s, idx) => [s.id, `adapt-scene-${idx + 1}`]));
      for (const item of targetShots) {
        const sceneNodeId = sceneIndexById.get(item.shot.sceneId);
        if (sceneNodeId) neededPrepIds.add(sceneNodeId);
        for (const cid of item.shot.characterIds) {
          const charNodeId = charIndexById.get(cid);
          if (charNodeId) neededPrepIds.add(charNodeId);
        }
      }
    }

    for (const node of prepNodes) {
      if (typeof limitShots === 'number' && !neededPrepIds.has(node.id)) continue;
      if (!isNodeDone(node)) ids.push(node.id);
    }
    for (const item of targetShots) {
      if (item.imgNode && !isNodeDone(item.imgNode)) ids.push(item.imgNode.id);
      if (item.vidNode && !isNodeDone(item.vidNode)) ids.push(item.vidNode.id);
      if (item.ttsNode && !isNodeDone(item.ttsNode)) ids.push(item.ttsNode.id);
    }
    if (typeof limitShots !== 'number' && editorNode && !stats.editorDone) {
      ids.push(editorNode.id);
    }
    return ids;
  };

  const runBatch = async (mode: 'preview' | 'full' | 'retry', nodeIds: string[]) => {
    if (nodeIds.length === 0) {
      setStageError(null);
      return;
    }
    if (nodeIds.some(id => nodeMap.get(id)?.type === 'video')) {
      if (autoRisk) return setStageError(t.editedPortraitAuto);
      if (activeModelDenied) return setStageError(copy.theWorkspacePlanDoesNotInclude);
    }
    setStageError(null);
    setRunningMode(mode);
    try {
      if (!canvas?.revision) throw new Error(copy.waitForTheCanvasToFinish);
      const accountScope = await resolveScope();
      const res = await api.runWorkflow(workflow.projectId, workflow.canvasId, { nodeIds }, canvas.revision, accountScope, undefined, undefined, locale);
      if (mountedRef.current && res.canvas) setCanvas(res.canvas);
      await refreshCanvas();
    } catch (err) {
      const state = await refreshCanvas();
      const stillRunning = Boolean(
        state?.hasActiveJob || state?.canvas.nodes.some((n) => n.data.status === 'running'),
      );
      if (mountedRef.current && !stillRunning) {
        setStageError(submissionError(copy, err));
      }
    } finally {
      if (mountedRef.current) {
        setRunningMode('idle');
        setCancelling(false);
      }
    }
  };

  const showBlockedShot = () => {
    if (!blockedShot) return;
    if (canRevise(blockedShot.num) && needsRevision(blockedShot.vidNode)) {
      setRevision(prev => prev?.number === blockedShot.num ? prev : { number: blockedShot.num, note: '' });
    }
    document.getElementById('adapt-shot-card-' + blockedShot.num)?.scrollIntoView({ block: 'center' });
  };

  const proposeShot = async () => {
    if (!revision || revision.generating || !analysisId || !workflow.runId) return;
    const { number, note } = revision;
    const pending = { ...revision, generating: true };
    setRevision(pending);
    try {
      const proposal = await remakeApi.reviseAdaptShot({
        analysisId, runId: workflow.runId, index: number, note: note.trim() || undefined,
      });
      if (mountedRef.current) setRevision(prev => prev === pending ? { ...revision, proposal } : prev);
    } catch (err) {
      if (mountedRef.current) setRevision(prev => prev === pending
        ? { ...revision, error: remakeErrorMessage(err, copy.theDirectorCannotReviseThisShot) } : prev);
    }
  };

  const handleRunFull = async () => {
    if (busy) return;
    const state = await refreshCanvas();
    if (state?.hasActiveJob || state?.canvas.nodes.some((n) => n.data.status === 'running')) return;
    const latest = state?.canvas ?? canvas;
    if (!latest) return;
    if (blockedShot) return showBlockedShot();
    const ids = collectPendingNodeIds();
    if (ids.length === 0 && editorNode) {
      await handleStitchOnly();
      return;
    }
    await runBatch('full', ids);
  };

  const handleRunPreview = async () => {
    if (busy) return;
    const state = await refreshCanvas();
    if (state?.hasActiveJob || state?.canvas.nodes.some((n) => n.data.status === 'running')) return;
    if (blockedShot && blockedShot.num <= 2) return showBlockedShot();
    const ids = collectPendingNodeIds(Math.min(2, shotCards.length));
    if (ids.length === 0) return;
    await runBatch('preview', ids);
  };

  const handleRetryAllFailed = async () => {
    if (busy) return;
    if (blockedShot) return showBlockedShot();
    const failedIds = stats.failedNodes.filter(n => !imageBlocked(n)).map((n) => n.id);
    if (failedIds.length === 0) return;
    await runBatch('retry', failedIds);
  };

  const handleStitchOnly = async () => {
    if (!editorNode) return;
    setStageError(null);
    setRunningMode('stitch');
    try {
      if (!canvas?.revision) throw new Error(copy.waitForTheCanvasToFinish);
      const accountScope = await resolveScope();
      const res = await api.runNode(workflow.projectId, workflow.canvasId, editorNode.id, undefined, canvas.revision, accountScope, undefined, undefined, undefined, locale);
      if (mountedRef.current && res.canvas) setCanvas(res.canvas);
      else await refreshCanvas();
    } catch (err) {
      if (mountedRef.current) {
        setStageError(submissionError(copy, err));
      }
    } finally {
      if (mountedRef.current) setRunningMode('idle');
    }
  };

  const handleRunSingleNode = async (
    nodeId: string, overrides?: Record<string, unknown>, verified?: { scope: string; revision: string }, confirmedVideoOrderId?: string,
  ) => {
    if (autoRisk && nodeMap.get(nodeId)?.type === 'video' && !overrides?.model) return setStageError(t.editedPortraitAuto);
    setStageError(null);
    setBusyNodeId(nodeId);
    try {
      const retake = shotCards.find(card => card.vidNode?.id === nodeId);
      const model = catalog.videoModel.find(m => m.id === overrides?.model);
      if (retake && model) {
        const durationSec = planShotTiming(retake.shot, model).durationSec;
        const total = shotCards.reduce((sum, card) => sum + (card === retake ? durationSec :
          card.vidNode?.data.outputAssets?.[0]?.durationSec ?? card.vidNode?.data.durationSec ?? card.shot.durationSec), 0);
        const warning = episodeLimitWarning(total, copy.episodeTooLong);
        if (warning) throw new Error(warning);
        overrides = { ...overrides, durationSec };
      }
      if (!canvas?.revision) throw new Error(copy.waitForTheCanvasToFinish);
      const accountScope = verified?.scope ?? await resolveScope();
      let expectedRevision = verified?.revision ?? canvas.revision;
      if (retake && canRevise(retake.num) && typeof overrides?.prompt === 'string') {
        // A proposal is ephemeral until accepted. Make the approved direction
        // the source of subsequent retakes, preserving the existing take history.
        const edited = structuredClone(canvas);
        const target = edited.nodes.find(n => n.id === nodeId);
        if (!target) throw new Error(copy.theShotChangedRefreshAndCheck);
        target.data.prompt = overrides.prompt;
        const approved = revision?.proposal;
        if (approved?.prompt === overrides.prompt && revision?.number === retake.num) {
          target.data.adaptDirection = { summary: approved.summary, action: approved.action };
        }
        const saved = await api.saveCanvas(workflow.projectId, edited);
        if (!saved.revision) throw new Error(copy.couldNotConfirmTheEditedVersion);
        expectedRevision = saved.revision;
        if (mountedRef.current) setCanvas(saved);
      }
      const res = await api.runNode(workflow.projectId, workflow.canvasId, nodeId, overrides, expectedRevision, accountScope, undefined, undefined, confirmedVideoOrderId, locale);
      if (mountedRef.current && res.canvas) setCanvas(res.canvas);
      else await refreshCanvas();
    } catch (err) {
      if (mountedRef.current) {
        setStageError(submissionError(copy, err));
      }
      await refreshCanvas();
    } finally {
      if (mountedRef.current) setBusyNodeId(null);
    }
  };

  const runFrame = (number: number, choice: FrameChoice, source: CanvasDocument, correction?: string, scope?: string) => {
    const image = source.nodes.find(n => n.id === 'adapt-shot-' + number + '-img');
    const video = source.nodes.find(n => n.id === 'adapt-shot-' + number + '-vid');
    if (!image || !video || !source.revision) return;
    const prod = readProduction(source.nodes);
    void handleRunSingleNode(choice === 'redraw' ? image.id : video.id, choice === 'redraw' ? {
      ...(prod.imageModel ? { model: prod.imageModel } : {}), ...(prod.imageProviderId ? { providerId: prod.imageProviderId } : {}),
      prompt: [image.data.prompt, correction && '本次首帧调整（以此为准）：' + correction].filter(Boolean).join('\n'),
    } : undefined, scope ? { scope, revision: source.revision } : undefined);
  };

  const chooseFrame = (number: number, choice: FrameChoice, correction?: string) => {
    if (!canvas || cancelling) return;
    if (!busy) return runFrame(number, choice, canvas, correction);
    const scope = displayedAccount?.accountScope;
    const snapshot = frameSnapshot(canvas, number);
    if (!scope || !batchId || !snapshot) return;
    setFrameQueue(prev => prev.some(item => item.number === number) ? prev :
      [...prev, { number, choice, correction, batchId, snapshot, scope }]);
  };

  // Only this open production page owns the queue. Never run a second writer
  // against the batch's revision, or replay a submission after a lost response.
  const dispatchFrame = useEffectEvent(async (entry: QueuedFrame, signal: AbortSignal) => {
    try {
      const scope = await resolveScope();
      if (signal.aborted) return;
      const [latest, jobs] = await Promise.all([
        api.getCanvas(workflow.projectId, workflow.canvasId), api.listJobs(workflow.projectId),
      ]);
      if (signal.aborted) return;
      const reason = checkFrameChoice(entry, latest, jobs, scope);
      setCanvas(latest);
      setFrameQueue(prev => prev.filter(item => item !== entry));
      if (reason) {
        pushToast(copy.shotNotSubmitted(entry.number, copy[reason]), 'warning');
        return;
      }
      runFrame(entry.number, entry.choice, latest, entry.correction, scope);
    } catch (error) {
      if (signal.aborted) return;
      setFrameQueue([]);
      setStageError(error instanceof ProductionAccountError ? error.message : copy.queueVerificationFailed);
    }
  });
  const nextFrame = frameQueue[0];
  useEffect(() => {
    if (!nextFrame || isGenerating || cancelling || savingSettings) return;
    const controller = new AbortController();
    void dispatchFrame(nextFrame, controller.signal);
    return () => controller.abort();
  }, [nextFrame, isGenerating, cancelling, savingSettings, workflow.projectId, workflow.canvasId]);

  const handleCancelActive = async () => {
    setFrameQueue([]);
    if (!isGenerating) return;
    setCancelling(true);
    try {
      const jobs = await api.listJobs(workflow.projectId);
      const activeJobs = jobs.filter((j) => isActiveCanvasJob(j, workflow.projectId, workflow.canvasId));
      await Promise.all(activeJobs.map((j) => api.cancelJob(j.id, workflow.projectId).catch(() => undefined)));
    } finally {
      await refreshCanvas();
      if (mountedRef.current) setCancelling(false);
    }
  };

  const formatNums = (nums: number[]) => (nums.length ? copy.affectedShots(nums.map((n) => `#${n}`).join(copy.shotNumberSeparator)) : '');

  const activeStepSummary = (() => {
    if (retrieving) return copy.checkingTheOriginalOrderAndRetrieving;
    if (recovery?.pending && !isGenerating) return recovery.label + copy.wasSubmittedButIsNotConfirmed;
    if (recovery && !isGenerating) return recovery.label + copy.isReadyWithTheProviderRetrieve;
    if (nextFrame && !isGenerating) return copy.checkingQueuedShot(nextFrame.number);
    if (reviewing === 'film' && isGenerating) return copy.reviewingFinalFilm;
    if (reviewing === 'frames' && isGenerating && !stats.runningVidNums.length) return copy.checkingAdjacentFirstFramesForConsistent;
    if (!isGenerating && pendingCheck) {
      return pendingCheck.held
        ? copy.shotContinuityHold(pendingCheck.num)
        : copy.shotFrameRedrawn(pendingCheck.num);
    }
    if (runningMode === 'stitch' || stats.editorRunning) {
      return stats.ttsTotal > 0 ? copy.dubbingAndRenderingTheFinalFilm : activeBurnSubtitles ? copy.renderingTheFinalFilmAndBurning : copy.editingAndRenderingTheFinalFilm;
    }
    if (isGenerating && nodeProgress) return nodeProgress;
    if (runningMode === 'preview' && direct) return copy.shootingTheFirstTwoTestShots;
    if (runningMode === 'preview') {
      if (stats.sceneRunning > 0) return copy.firstTwoTestShotsMatchingScene(stats.sceneDone, stats.sceneTotal);
      if (stats.runningImgNums.length > 0) return copy.firstTwoTestShotsGeneratingFirst(formatNums(stats.runningImgNums));
      if (stats.runningVidNums.length > 0) return copy.firstTwoTestShotsGeneratingVideo(formatNums(stats.runningVidNums));
      return copy.shootingTheFirstTwoTestShots2;
    }
    if (runningMode === 'retry') return copy.reshootingFailedShotsOnlyCompletedAssets;
    if (runningMode === 'full' || isGenerating) {
      if (stats.charRunning > 0 || stats.charDone < stats.charTotal) {
        return copy.generatingRemainingCharacterLooks(stats.charDone, stats.charTotal);
      }
      if (stats.sceneRunning > 0 || (stats.sceneTotal > 0 && stats.sceneDone < stats.sceneTotal && stats.imgDone === 0)) {
        return copy.matchingLightingForScenesBeforeMaking(stats.sceneTotal, stats.sceneDone, stats.sceneTotal);
      }
      if (stats.runningImgNums.length > 0 || (!stats.runningVidNums.length && stats.imgDone < stats.imgTotal)) {
        return copy.generatingFirstFrames(stats.imgDone, stats.imgTotal, formatNums(stats.runningImgNums));
      }
      if (stats.runningVidNums.length > 0 || stats.vidDone < stats.vidTotal) {
        return copy.generatingVideo(stats.vidDone, stats.vidTotal, formatNums(stats.runningVidNums));
      }
      if (stats.runningTtsNums.length > 0) {
        return copy.generatingDubbing(stats.ttsDone, stats.ttsTotal, formatNums(stats.runningTtsNums));
      }
      return stats.ttsTotal > 0 ? copy.dubbingAndAssemblingTheFinalFilm : activeBurnSubtitles ? copy.assemblingTheFinalFilmWithBurned : copy.assemblingTheFinalFilm;
    }
    if (failedPrep) return failedPrep.data.label + copy.didNotFinishSuffix + humanizeNodeError(failedPrep.data.errorMessage);
    const failedShot = stats.failedNodes.find(n => !isUpstreamIncomplete(n.data.errorMessage, n.data.errorCode));
    if (failedShot) return humanizeNodeError(failedShot.data.errorMessage);
    if (finalVideoUrl && stats.editorDone) return copy.theCompleteFilmIsReadyPlay;
    if (stats.vidTotal && stats.vidDone === stats.vidTotal && stats.ttsDone === stats.ttsTotal) return copy.allShotsAreReadyTheEdit;
    if (stats.vidDone > 0) return copy.shotsAreReadyFinishTheRemaining(stats.vidDone, stats.vidTotal);
    if (direct) return copy.directVideoNotice;
    return copy.theCastAndScriptAreReady(workflow.shots.length);
  })();

  const scenePreparing =
    stats.sceneRunning > 0 ||
    (isGenerating && stats.charDone >= stats.charTotal && stats.sceneTotal > 0 && stats.sceneDone < stats.sceneTotal && stats.runningImgNums.length === 0);
  const charActive = stats.charRunning > 0 || (isGenerating && stats.charDone < stats.charTotal);
  const imgActive = !charActive && (scenePreparing || stats.runningImgNums.length > 0);
  const vidActive = stats.runningVidNums.length > 0;
  const finishActive = stats.runningTtsNums.length > 0 || stats.editorRunning || runningMode === 'stitch';

  const phases: Array<{ label: string; value: string; detail?: string; done: boolean; active: boolean }> = [
    {
      label: copy.characterLooks,
      value: `${stats.charDone}/${stats.charTotal}`,
      detail: charActive ? copy.generatingUnlockedCharacterLooks : undefined,
      done: stats.charDone >= stats.charTotal && stats.charTotal > 0,
      active: charActive,
    },
    {
      label: copy.firstFrames,
      value: `${stats.imgDone}/${stats.imgTotal}`,
      detail: scenePreparing
        ? copy.matchingSceneLighting(stats.sceneDone, stats.sceneTotal)
        : stats.runningImgNums.length > 0
          ? copy.drawingShot(stats.runningImgNums.map((n) => `#${n}`).join(copy.shotNumberSeparator))
          : stats.sceneTotal > 0 && stats.sceneDone < stats.sceneTotal && stats.imgDone === 0
            ? copy.lightingForScenesWillBeMatched(stats.sceneTotal)
            : undefined,
      done: stats.imgDone >= stats.imgTotal && stats.imgTotal > 0 && stats.sceneDone >= stats.sceneTotal,
      active: imgActive,
    },
    {
      label: copy.videoShots,
      value: `${stats.vidDone}/${stats.vidTotal}`,
      detail: stats.runningVidNums.length > 0
        ? copy.generatingShot(stats.runningVidNums.map((n) => `#${n}`).join(copy.shotNumberSeparator))
        : undefined,
      done: stats.vidDone >= stats.vidTotal && stats.vidTotal > 0,
      active: vidActive,
    },
    {
      label: stats.ttsTotal > 0 ? copy.dubbingAndFinalEdit : activeBurnSubtitles ? copy.subtitlesAndFinalEdit : copy.finalEdit,
      value: stats.editorDone
        ? copy.filmReady
        : stats.editorRunning || runningMode === 'stitch'
          ? copy.assembling
          : stats.ttsTotal > 0
            ? copy.dubbing2(stats.ttsDone, stats.ttsTotal)
            : copy.readyToAssemble,
      detail: stats.runningTtsNums.length > 0
        ? copy.dubbingDialogueForShot(stats.runningTtsNums.map((n) => `#${n}`).join(copy.shotNumberSeparator))
        : stats.editorRunning || runningMode === 'stitch'
          ? copy.renderingTheFinalMp4
          : undefined,
      done: stats.editorDone,
      active: finishActive,
    },
  ];

  return (
    <div className="adp-prod" data-testid="adapt-production-stage">
      <section className="adp-block">
        <div className="adp-lead">
          <span className="adp-kicker">{copy.production}{workflow.shots.length}{copy.shotCountSeparator}{' '}
            {stats.editorDone ? copy.theFinalFilmIsReady : copy.progressVideoShots(stats.percent, stats.vidDone, stats.vidTotal)}
          </span>
          <h1 className="adp-lead-title">《{workflow.adaptedTitle}》</h1>
          <p className="adp-lead-text" role="status">
            {activeStepSummary}
          </p>
          {!busy && settings.autoFilmReview && <p className="adp-note">{reviewNotice(settings, copy)}</p>}
        </div>

        <div className="adp-prod-toolbar">
          <div className="adp-row">
            {retrieving ? (
              <Button type="button" size="lg" disabled loading>{copy.checkingOriginalOrder}</Button>
            ) : !busy && recovery ? (
              <Button type="button" variant="primary" size="lg" onClick={() => retrieveOriginal(recovery.id)}
                data-testid="adapt-recover-video" icon={<Download size={14} aria-hidden="true" />}>
                {recovery.pending ? copy.checkOriginalOrder : copy.retrieveOriginalVideo}
              </Button>
            ) : !busy ? (
              <>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  icon={<Sparkles size={14} aria-hidden="true" />}
                  onClick={pendingCheck?.held
                    ? () => document.getElementById('adapt-shot-card-' + pendingCheck.num)?.scrollIntoView({ block: 'center' })
                    : handleRunFull}
                  data-testid="adapt-run-full-btn"
                >
                  {pendingCheck?.held ? copy.reviewFirstFramesAwaitingApproval : blockedShot ? copy.viewShotsThatNeedChanges : stats.editorDone
                    ? copy.reassembleTheFullFilm
                    : stats.vidDone === stats.vidTotal && stats.ttsDone === stats.ttsTotal
                      ? copy.assembleTheFullFilm
                      : stats.vidDone > 0
                      ? copy.finishTheRemainingShotsAndAssemble
                      : copy.generateFullFilm}
                </Button>
                {stats.vidDone < Math.min(2, shotCards.length) && shotCards.length > 2 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    icon={<Play size={13} aria-hidden="true" />}
                    onClick={handleRunPreview}
                    data-testid="adapt-run-preview-btn"
                  >{copy.generateTheFirstTwoTestShots}</Button>
                )}
                {canStitchOnly && stats.vidDone < stats.vidTotal && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    icon={<Film size={13} aria-hidden="true" />}
                    onClick={handleStitchOnly}
                  >{copy.shotPreview(stats.vidDone)}</Button>
                )}
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                icon={<Square size={14} aria-hidden="true" />}
                loading={cancelling}
                disabled={cancelling}
                onClick={handleCancelActive}
              >
                {cancelling ? copy.stopping : copy.stopGeneration}
              </Button>
            )}
          </div>

          <div className="adp-row">
            {canvas && <ProductionSettings stage="prod" liveCast={liveCast}
              sceneDurations={workflow.shots.some(s => s.lines) ? workflow.shots.map(s => s.requestedDurationSec ?? s.durationSec) : undefined}
              onOpenDraft={onOpenDraft} sourceLocked={!canSwitchSource} list={catalog} value={displaySettings} busy={busy} excluded={denied}
              locked={audioModeLocked(canvas.nodes)} onChange={next => void changeSettings(next)} />}
            <Button type="button" variant="ghost" size="md" onClick={onOpenStoryboard}>{copy.shotList}</Button>
            <Button
              type="button"
              variant="ghost"
              size="md"
              icon={
                copiedBrief ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />
              }
              onClick={onCopyBrief}
            >
              {copiedBrief ? copy.instructionsCopied : copy.copyAgentInstructions}
            </Button>
            {onAdaptAgain && (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={onAdaptAgain}
                data-testid="adapt-again-btn"
              >{copy.makeAnotherAdaptationOfThisSource}</Button>
            )}
            <Button type="button" variant="ghost" size="md" onClick={onOpenCanvas}>{copy.openInCanvasAdvanced}<ArrowRight size={13} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <ol className="adp-prod-phases">
          {(direct ? phases.slice(2) : phases).map((phase, idx) => (
            <li key={phase.label} className="adp-prod-phase" data-done={phase.done} data-active={phase.active}>
              <span className="adp-prod-phase-label">
                <span className="adp-formula-num">{String(idx + 1).padStart(2, '0')}</span>
                {phase.label}
              </span>
              <span className="adp-prod-phase-val">
                {phase.value}
                {phase.active ? (
                  <Loader2 size={14} className="adp-spin" aria-hidden="true" />
                ) : (
                  phase.done && <Check size={14} aria-hidden="true" />
                )}
              </span>
              {phase.detail && <span className="adp-note">{phase.detail}</span>}
            </li>
          ))}
        </ol>

        {busy && (
          <div className="adp-prod-progress-wrap">
            <div className="adp-prod-progress-meta">
              <span className="adp-prod-progress-live">
                <Loader2 size={12} className="adp-spin" aria-hidden="true" />
                {activeStepSummary}
              </span>
              <span className="adp-note">
                {isGenerating && <>{copy.elapsedTime}<ElapsedTime since={jobStarted} /> · </>}{copy.overallProgress}{stats.percent}%（{stats.doneUnits}/{stats.allUnits}）
              </span>
            </div>
            <div
              className="adp-prod-progress-track"
              role="progressbar"
              aria-label={copy.productionProgress}
              aria-valuenow={stats.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="adp-prod-progress-fill" style={{ width: `${Math.max(4, stats.percent)}%` }} />
            </div>
          </div>
        )}

        {portraitRisk && !stageError && <Alert variant="neutral" description={autoRisk ? t.editedPortraitAuto : t.editedPortraitFixed} />}
        {stageError && !(pendingCheck && stageError.includes(copy.firstFrameAwaitingApproval)) && (
          <Alert variant="error" description={stageError} />
        )}
        {draftSyncError && (
          <Alert variant="error" data-testid="adapt-draft-sync-error" description={draftSyncError}
            action={onRetryDraftSync && <Button type="button" variant="secondary" size="sm" loading={retryingDraftSync} data-testid="adapt-retry-draft-sync" onClick={onRetryDraftSync}>{t.retryDraftSync}</Button>} />
        )}

        {stats.failedNodes.length > 0 && !pendingCheck && !busy && !recovery && (
          <div className="adp-prod-error-bar">
            <div className="adp-prod-error-text">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>
                {failedPrep
                  ? copy.finishTheMissingCastOrScene
                  : stats.failedShotNums.length > 0
                  ? copy.shotDidNotFinishCompletedShots(stats.failedShotNums.map((n) => `#${n}`).join(copy.shotNumberSeparator))
                  : copy.assetsFailedToGenerateYouCan(stats.failedNodes.length)}
              </span>
            </div>
            {failedPrep && canSwitchSource && directAvailable && (
              <Button type="button" variant="secondary" size="sm" data-testid="adapt-switch-direct"
                onClick={() => void changeSettings({ ...displaySettings, directVideo: true })}>
                切换为文生视频
              </Button>
            )}
            {failedPrep && !imageBlocked(failedPrep) && (
              <Button type="button" variant="secondary" size="sm"
                data-testid="adapt-retry-prep" onClick={() => void handleRunSingleNode(failedPrep.id)}>{copy.retryOnlyThisImage}</Button>
            )}
            <Button
              type="button" variant="secondary" size="sm" icon={<RefreshCw size={12} aria-hidden="true" />}
              disabled={!blockedShot && stats.failedNodes.every(node => imageBlocked(node))}
              onClick={handleRetryAllFailed}
            >
              {blockedShot ? copy.viewShot(blockedShot.num) : copy.retryAllFailedItems}
            </Button>
          </div>
        )}
      </section>

      {finalVideoUrl && (
        <section className="adp-block">
          <video ref={player} className="adp-prod-final-video" src={finalVideoUrl} controls playsInline />
          <div className="adp-prod-final-bar">
            <div className="adp-prod-final-text">
              <span className="adp-prod-final-title">《{workflow.adaptedTitle}》{stats.editorDone ? copy.fullFilmReady : editorNode?.data.stale ? copy.previousEdit : copy.editedPreview}</span>
              <span className="adp-note">
                {stats.editorDone ? copy.downloadTheFilmOrReshootIndividual : editorNode?.data.stale ? copy.shotsChangedAssembleTheFilmAgain : copy.thisIsAPreviewFinishThe}
              </span>
            </div>
            <div className="adp-row">
              <Button type="button" variant="ghost" size="md" onClick={onOpenCanvas}>{copy.refineInCanvasOrContinueWith}</Button>
              <a
                className="adp-download-link"
                href={finalVideoUrl}
                download={`${workflow.adaptedTitle || 'adapted-short-drama'}.mp4`}
              >
                <Download size={13} aria-hidden="true" />
                {stats.editorDone ? copy.downloadFullMp4 : copy.downloadPreviewMp4}
              </a>
            </div>
          </div>
          {stats.editorDone && !isGenerating && (
            <div className="adp-film-review" data-testid="adapt-film-review">
              <span className="adp-note" role="status">
                {film?.status === 'passed' ? copy.automaticReviewFoundNoMajorIssues :
                  film?.status === 'issues' && film.issues.length
                    ? copy.automaticReviewFlaggedIssuesSelectA(film.issues.length)
                    : !film && !settings.autoFilmReview ? copy.automaticReviewWasOffForThis : copy.noAutomaticReviewIsAvailableFor}
              </span>
              {film?.retake && (
                <span className="adp-note">{copy.shot}{film.retake.shotNumber}{copy.retakeShotSeparator}{film.retake.outcome === 'accepted' ? copy.theReshootPassedReviewTheNew :
                    film.retake.outcome === 'kept' ? copy.theReshootDidNotPassReview : copy.theReshootDidNotFinishThe}
                </span>
              )}
              {film?.status === 'issues' && film.issues.map((issue, index) => {
                const target = revisionFromIssue(issue, shotCards.length);
                const canAdjust = target && canRevise(target.number);
                const tenth = Math.floor(issue.atSec * 10) % 10;
                const clock = sourceClock(Math.floor(issue.atSec)) + (tenth ? '.' + tenth : '');
                return (
                  <div className="adp-film-issue" key={index}>
                    <Button type="button" size="sm" variant="secondary" aria-label={copy.reviewFilmAt(clock)}
                      onClick={() => seekFilm(player.current, issue.atSec)}>{clock}</Button>
                    <div className="adp-prod-final-text">
                      <span>{issueKind[issue.kind]}{target && copy.shot2(target.number)}　{issue.reason}</span>
                      <span className="adp-note">{issue.suggestion}</span>
                    </div>
                    {target && (
                      <Button type="button" variant="ghost" size="sm" disabled={busy || revision?.generating}
                        onClick={() => {
                          player.current?.pause();
                          if (canAdjust && !revision) setRevision({ ...target, filmAssetId: film.assetId });
                          requestAnimationFrame(() => {
                            const card = document.getElementById('adapt-shot-card-' + target.number);
                            card?.querySelector('textarea')?.focus({ preventScroll: true });
                            card?.scrollIntoView({ block: 'center' });
                          });
                        }}>{canAdjust && !revision ? copy.useInDirectorRevision : copy.viewThisShot}</Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <section className="adp-block">
        <div className="adp-block-head">
          <div className="adp-heading">
            <h2 className="adp-section-title">{copy.shotProgress}</h2>
            <span className="adp-note">
              {stats.vidDone} / {stats.vidTotal}{copy.shotsHaveVideoEachShotCan}</span>
          </div>
        </div>

        <div className="adp-prod-shots-grid">
          {shotCards.map(({ num, shot, imgNode, vidNode, ttsNode, held, redrawn }) => {
            const review = vidNode?.data.adaptFrameReview;
            const continuity = currentObservation(vidNode?.data, vidNode?.data.adaptContinuity);
            const imgUrl = nodePrimaryAssetUrl(workflow.projectId, imgNode);
            const vidUrl = held || redrawn ? null : nodePrimaryAssetUrl(workflow.projectId, vidNode);
            const ttsUrl = nodePrimaryAssetUrl(workflow.projectId, ttsNode);
            const imgRunning = imgNode?.data.status === 'running' || busyNodeId === imgNode?.id;
            const vidRunning = vidNode?.data.status === 'running' || busyNodeId === vidNode?.id;
            const ttsRunning = ttsNode?.data.status === 'running' || busyNodeId === ttsNode?.id;
            const isRunning = imgRunning || vidRunning || ttsRunning;

            const errNode =
              imgNode?.data.status === 'error'
                ? imgNode
                : vidNode?.data.status === 'error'
                  ? vidNode
                  : ttsNode?.data.status === 'error'
                    ? ttsNode
                    : undefined;

            const adjustable = canRevise(num);
            const reviewingShot = adjustable && revision?.number === num;
            const direction = vidNode?.data.adaptDirection;
            const shotLabel = direction ? copy.reshoot + direction.summary : direct ? copy.originalShot + shot.title : shot.title;
            const original = recoveries.find(order => order.nodeId === vidNode?.id);
            const switched = switchedShotOrder(original, vidNode, canvas, activeVideoModel);
            const checkingOrder = isGenerating && errNode === vidNode &&
              vidNode?.data.errorMessage?.includes('still pending confirmation');
            const policyHold = needsRevision(errNode);
            const queued = frameQueue.find(item => item.number === num);
            const canQueue = Boolean(batchId && displayedAccount?.accountScope && !cancelling && !isRunning &&
              held && canvas && frameSnapshot(canvas, num));
            const waiting = held || redrawn;
            const editKey = num + '/' + review?.frameId + '/' + review?.key;
            const correction = frameEdits[editKey] ?? review?.correction ?? '';
            const status = (key: string) => formatProgress('progress.' + key, locale);
            const statusText = original || checkingOrder
              ? (original?.pending || checkingOrder ? status('orderCheck') : status('retrieve')) + (vidUrl ? ' · ' + status('previous') : '')
              : queued ? (queued.choice === 'redraw' ? status('redrawQueue') : status('shootQueue'))
              : policyHold ? status('adjust') : held ? status('frameCheck') : redrawn ? status('redrawn')
              : vidRunning
                ? status('shotVideo')
                : imgRunning
                  ? status('shotFrame')
                  : ttsRunning
                    ? status('shotVoice')
                    : errNode?.data.errorMessage?.includes('上游节点未完成') ? status('waitingAssets') : errNode
                      ? vidUrl ? status('retakeError') : status('generationError')
                      : vidUrl ? status('videoReady') : imgUrl
                        ? status('frameReady')
                        : status('pendingShot');
            const currentVideoModel = vidNode?.data.model ?? '';
            const clipSec = vidNode?.data.outputAssets?.[0]?.durationSec;
            const displaySec = clipSec ? Math.round(clipSec * 10) / 10 : vidNode?.data.durationSec ?? shot.durationSec;
            const fallbackVideoModel = currentVideoModel.includes('magi-2')
              ? 'opendesign:happywan'
              : 'opendesign:magi-2';
            const fallbackVideoLabel = fallbackVideoModel.includes('magi-2') ? 'MAGI-2' : 'HappyWan';

            return (
              <article
                key={num}
                id={'adapt-shot-card-' + num}
                className="adp-prod-shot"
                data-state={waiting || original || checkingOrder ? 'review' : errNode ? 'error' : vidUrl ? 'done' : isRunning ? 'running' : 'idle'}
              >
                <div className="adp-prod-shot-media">
                  {vidUrl ? (
                    <InlineVideo src={vidUrl} label={copy.play} muted loop />
                  ) : imgUrl ? (
                    <MediaThumbnail src={imgUrl} alt={shot.title} />
                  ) : (
                    <div className="adp-prod-shot-placeholder">
                      {isRunning ? (
                        <Loader2 size={18} className="adp-spin" aria-hidden="true" />
                      ) : (
                        <Film size={18} aria-hidden="true" />
                      )}
                    </div>
                  )}
                  <span className="adp-prod-shot-badge">
                    S{String(num).padStart(2, '0')} · {displaySec}s
                  </span>
                  <span className="adp-prod-shot-status" data-tone={waiting || original || checkingOrder ? 'review' : errNode ? 'error' : vidUrl ? 'done' : 'neutral'}>
                    {isRunning && <Loader2 size={10} className="adp-spin" aria-hidden="true" />}
                    {statusText}
                  </span>
                </div>

                <div className="adp-prod-shot-body">
                  <div className="adp-prod-shot-title" title={shotLabel}>
                    {shotLabel}
                  </div>
                  {adjustable && !reviewingShot && vidNode?.data.prompt && (
                    <div className="adp-shot-revision">
                      <details>
                        <summary>{copy.viewCurrentShootingPlan}</summary>
                        {direction && <p>{copy.originalShot2}{shot.title}</p>}
                        {direction?.action || vidNode.data.prompt}
                        {continuity?.status === 'observed' && continuity.ending && <p>{copy.actualEnding}{continuity.ending}</p>}
                      </details>
                    </div>
                  )}
                  {shot.dialogue && (
                    <p className="adp-prod-shot-line">
                      {ttsUrl && <Volume2 size={12} aria-hidden="true" />} “{shot.dialogue}”
                    </p>
                  )}

                  {held ? (
                    <div className="adp-frame-check">
                      <label>
                        <strong>{copy.redrawSuggestion}</strong>{!queued && !isRunning && <span>{copy.editable}</span>}
                        <textarea className="adp-inline" rows={4} maxLength={600}
                          aria-label={copy.redrawSuggestionForShot(num)} data-testid="adapt-frame-correction"
                          value={correction} readOnly={Boolean(queued || isRunning)} placeholder={copy.describeHowToChangeTheImage}
                          onChange={e => {
                            const text = e.currentTarget.value;
                            setFrameEdits(prev => ({ ...prev, [editKey]: text }));
                          }} />
                      </label>
                      <details open={!review?.correction}>
                        <summary>{copy.whyThisShotWasPaused}</summary>
                        {frameReason(vidNode?.data.errorMessage)}
                      </details>
                      {busy && !isRunning && <p role="status">
                        {queued ? copy.automatically + (queued.choice === 'redraw' ? copy.redrawTheFirstFrame : copy.keepTheFirstFrameAndShoot) + copy.afterThisBatchLeavingThisPage
                          : cancelling ? copy.stoppingGeneration
                          : savingSettings ? copy.savingShootingSettings
                          : (stats.runningVidNums.length ? copy.shotsBeingGenerated(stats.runningVidNums.join(copy.shotNumberSeparator)) : copy.thisBatchIsStillRunning) +
                            (canQueue ? copy.queueAnActionNowToRun : copy.youCanEditThisFirstFrame)}
                      </p>}
                    </div>
                  ) : checkingOrder ? (
                    <p className="adp-note">{copy.checkTheOriginalOrderAfterThis}</p>
                  ) : switched ? null : original ? (
                    <p className="adp-note">{original.pending ? copy.theOrderIsUnconfirmedCheckIt : copy.theVideoIsReadyWithThe}</p>
                  ) : !redrawn && errNode ? (
                    <p className="adp-prod-shot-err">{humanizeNodeError(errNode.data.errorMessage)}</p>
                  ) : review?.status === 'unavailable' ? (
                    <p className="adp-note">{copy.couldNotCheckAdjacentFirstFrames}</p>
                  ) : null}

                  {continuity?.status === 'unavailable' && (
                    <p className="adp-note">{copy.couldNotReviewThisShotS}</p>
                  )}
                  {reviewingShot && revision && vidNode && (
                    <div className="adp-shot-revision">
                      <textarea className="adp-inline" rows={2} disabled={busy || revision.generating}
                        aria-label={copy.revisionIdeaForShot(num)} maxLength={300} value={revision.note}
                        placeholder={copy.whatShouldChangeLeaveBlankTo}
                        onChange={e => setRevision({ number: num, note: e.target.value, filmAssetId: revision.filmAssetId })} />
                      {revision.error && <p role="alert" className="adp-prod-shot-err">{revision.error}</p>}
                      {revision.proposal && (
                        <>
                          <p>{revision.proposal.summary}</p>
                          <details><summary>{copy.viewShootingPrompt}</summary>{revision.proposal.prompt}</details>
                        </>
                      )}
                      <div className="adp-row">
                        {revision.proposal ? (
                          <Button type="button" size="sm" variant="primary" disabled={busy}
                            icon={<VideoGenerate size={13} aria-hidden="true" />}
                            onClick={() => {
                              const proposal = revision.proposal;
                              if (!proposal) return;
                              setRevision(undefined);
                              void handleRunSingleNode(vidNode.id, { prompt: proposal.prompt });
                            }}>{copy.applyAndReshootThisShot}</Button>
                        ) : (
                          <Button type="button" size="sm" variant="secondary" loading={revision.generating}
                            disabled={busy || revision.generating} onClick={() => void proposeShot()}>
                            {revision.generating ? copy.revisingTheShot : copy.generateANewShootingPlan}
                          </Button>
                        )}
                        <Button type="button" size="sm" variant="ghost" disabled={revision.generating}
                          onClick={() => setRevision(undefined)}>{copy.cancel}</Button>
                      </div>
                    </div>
                  )}
                  <div className="adp-prod-shot-actions">
                    {!original && !checkingOrder && adjustable && !reviewingShot && (errNode ? errNode === vidNode : vidUrl) && (
                      <Button type="button" variant="secondary" size="sm"
                        disabled={busy || revision?.generating} icon={<Wand2 size={12} aria-hidden="true" />}
                        onClick={() => setRevision({ number: num, note: '' })}>{copy.reviseThisShot}</Button>
                    )}
                    {checkingOrder ? null : switched && vidNode ? (
                      <ShotOrderChoice number={num} order={switched.order} busy={busy} onCheck={() => retrieveOriginal(switched.id)}
                        onConfirmNew={() => void handleRunSingleNode(vidNode.id, switched.overrides, undefined, switched.id)} />
                    ) : original ? (
                      <Button type="button" variant="secondary" size="sm" disabled={busy}
                        data-testid={'adapt-recover-video-' + num}
                        aria-label={copy.shotPrefix + num + copy.orderShotSeparator + (original.pending ? copy.checkOriginalOrder : copy.retrieveOriginalVideo)}
                        onClick={() => retrieveOriginal(original.id)}>
                        {original.pending ? copy.checkOriginalOrder : copy.retrieveOriginalVideo}
                      </Button>
                    ) : policyHold && (!adjustable || errNode !== vidNode) ? (
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onOpenCanvas}>{copy.adjustContentInCanvas}</Button>
                    ) : reviewingShot || policyHold ? null : queued ? (
                      <Button type="button" variant="secondary" size="sm" data-testid="adapt-cancel-frame"
                        onClick={() => setFrameQueue(prev => prev.filter(item => item !== queued))}>{copy.removeFromQueue}</Button>
                    ) : held && imgNode && vidNode ? (
                      <>
                        <Button type="button" variant="secondary" size="sm" disabled={(busy && !canQueue) || !correction.trim()}
                          icon={<ImageGenerate size={13} aria-hidden="true" />}
                          data-testid="adapt-redraw-frame" onClick={() => chooseFrame(num, 'redraw', correction.trim())}>
                          {canQueue ? copy.queueSuggestedRedraw : copy.redrawTheFirstFrameAsSuggested}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" disabled={busy && !canQueue}
                          icon={<VideoGenerate size={13} aria-hidden="true" />}
                          data-testid="adapt-keep-frame" onClick={() => chooseFrame(num, 'keep')}>
                          {canQueue ? copy.keepFirstFrameAndQueueShooting : copy.keepFirstFrameAndShoot}
                        </Button>
                      </>
                    ) : redrawn && vidNode ? (
                      <Button
                        type="button" variant="secondary" size="sm" disabled={busy}
                        icon={<VideoGenerate size={13} aria-hidden="true" />}
                        onClick={() => void runBatch('retry', [vidNode.id])}
                      >{copy.reviewAndShoot}</Button>
                    ) : errNode ? (
                      <>
                        <Button
                          type="button" variant="ghost" size="sm"
                          icon={<RefreshCw size={12} aria-hidden="true" />}
                          disabled={busy || imageBlocked(errNode)}
                          onClick={() => {
                            if (imgNode && errNode.id === imgNode.id) {
                              const ids = [
                                imgNode.id,
                                ...(vidNode && !isNodeDone(vidNode) ? [vidNode.id] : []),
                                ...(ttsNode && !isNodeDone(ttsNode) ? [ttsNode.id] : []),
                              ];
                              void runBatch('retry', ids);
                            } else {
                              void handleRunSingleNode(errNode.id);
                            }
                          }}
                        >{copy.retryThisShot}</Button>
                        {!settings.videoModelMode && !shot.lines && errNode.id === vidNode?.id && catalog.videoModel.some(m => m.id === fallbackVideoModel) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            icon={<VideoGenerate size={13} aria-hidden="true" />}
                            disabled={busy || imageBlocked(errNode)}
                            onClick={() =>
                              void handleRunSingleNode(errNode.id, { model: fallbackVideoModel })
                            }
                          >{copy.switchModelAndReshoot(fallbackVideoLabel)}</Button>
                        )}
                      </>
                    ) : vidNode && (imgUrl || direct) ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        icon={<VideoGenerate size={13} aria-hidden="true" />}
                        disabled={busy}
                        onClick={() =>
                          void handleRunSingleNode(
                            vidNode.id,
                            activeVideoModel && activeVideoModel !== vidNode.data.model
                              ? { model: activeVideoModel }
                              : undefined,
                          )
                        }
                      >
                        {vidUrl ? copy.reshootVideo : copy.shootOnlyThisShot}
                      </Button>
                    ) : imgNode ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        icon={<ImageGenerate size={13} aria-hidden="true" />}
                        disabled={busy}
                        onClick={() => void handleRunSingleNode(
                          imgNode.id,
                          (activeImageModel && activeImageModel !== imgNode.data.model) || (settings.imageProviderId && settings.imageProviderId !== imgNode.data.providerId)
                            ? { ...(activeImageModel ? { model: activeImageModel } : {}), ...(settings.imageProviderId ? { providerId: settings.imageProviderId } : {}) }
                            : undefined,
                        )}
                      >
                        先画这一镜首帧
                      </Button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
