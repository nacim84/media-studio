import { use, useMemo } from 'react';
import { PortalContainer } from '../../productRoot';
import SlidersHorizontal from 'open-design-ui/icons/equalizer-line';
import { Button } from 'open-design-ui/button';
import { Popover, PopoverContent, PopoverTrigger } from 'open-design-ui/popover';
import { Tabs, TabsIndicator, TabsList, TabsTrigger } from 'open-design-ui/tabs';
import { BRAND } from '@shared/brand';
import type { AdaptProductionConfig } from '@shared/remake-types';
import type { ModelDescriptor } from '@shared/types';
import {
  adaptationModels, decodeImageModelChoice, encodeImageModelChoice, findImageModel,
  preferredAdaptImageChoice, recommendProductionVideo, supportsDirectVideo,
} from '@shared/adapt-production';
import { durationLabel, shootingDurations, supportsTimedTakes } from '@shared/adapt-timing';
import type { RemakeWorkspaceCopy } from '../../i18n/remake-workspace';
import { useI18n } from '../../store/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { SelectDropdown } from '../common/SelectDropdown';
import { reviewNotice, reviewOptions } from './film-review';

export function useProductionModels() {
  const models = useAppStore(s => s.models);
  const providers = useAppStore(s => s.providers);
  const signedIn = useAppStore(s => s.accountStatus?.signedIn);
  return useMemo(() => {
    const enabled = models.filter(m => {
      if (m.providerKind === 'opendesign-account') return signedIn !== false;
      const p = providers.find(p => p.id === m.providerId);
      return p?.enabled && (!['atlascloud', 'wavespeed', 'fal', 'imagineart'].includes(p.kind) || p.hasApiKey);
    });
    const catalog = adaptationModels(enabled);
    // The legacy catalog only contains models that can take reference frames.
    catalog.videoModel.push(...enabled.filter(requiresDirect));
    const providerNames = new Map(providers.map(p => [p.id, p.kind === 'opendesign-account' ? BRAND.displayName : p.name]));
    return { ...catalog, providerNames };
  }, [models, providers, signedIn]);
}

export function requiresDirect(model?: ModelDescriptor) {
  return !!model && supportsDirectVideo(model) && !adaptationModels([model]).videoModel.length;
}

type Catalog = ReturnType<typeof useProductionModels>;
export function productionDefaults(list: Pick<Catalog, 'imageModel' | 'videoModel' | 'audioModel'>, recommendation?: string): AdaptProductionConfig {
  const pick = (models: ModelDescriptor[], id: string) => models.find(m => m.id === id) ?? models[0];
  const video = pick(list.videoModel, recommendation || 'opendesign:happywan');
  const chosenImage = preferredAdaptImageChoice(list.imageModel, '3:4').imageModel
    ? preferredAdaptImageChoice(list.imageModel, '3:4')
    : preferredAdaptImageChoice(list.imageModel);
  return {
    videoModel: video?.id || recommendation || '',
    ...(chosenImage.imageProviderId ? { imageProviderId: chosenImage.imageProviderId } : {}),
    imageModel: chosenImage.imageModel,
    audioModel: pick(list.audioModel, 'opendesign:byteplus-tts-2')?.id || '',
    audioSyncMode: video?.supportsAudioOutput ? 'native' : 'tts',
    directVideo: requiresDirect(video) || undefined,
    burnSubtitles: true,
    ...reviewOptions('review'),
  };
}

export function modelOption(m: ModelDescriptor, copy: RemakeWorkspaceCopy) {
  const price = m.priceLabel && !['OpenDesign Cloud', 'TBD'].includes(m.priceLabel) ? m.priceLabel : copy.unknownPrice;
  const duration = m.modality === 'video' && durationLabel(shootingDurations(m), copy.durationUnit);
  const label = [m.displayName, requiresDirect(m) && copy.textToVideoOnly, duration, m.modality === 'video' && m.supportsAudioOutput && copy.nativeAudioSupported, price]
    .filter(Boolean).join(' · ');
  return { value: m.id, shortLabel: m.displayName, label };
}

export function imageModelOption(
  m: ModelDescriptor,
  copy: RemakeWorkspaceCopy,
  models: ModelDescriptor[],
  providerNames?: ReadonlyMap<string, string>,
) {
  const base = modelOption(m, copy);
  const duplicate = models.some(
    other => other !== m && other.providerId !== m.providerId && (other.id === m.id || other.displayName === m.displayName),
  );
  const suffix = duplicate ? (providerNames?.get(m.providerId) || m.providerId) : '';
  return {
    value: encodeImageModelChoice(m),
    shortLabel: suffix ? `${base.shortLabel} (${suffix})` : base.shortLabel,
    label: suffix ? `${base.label} · ${suffix}` : base.label,
  };
}

const AUTO = '__adapt_auto__';
function autoOption(copy: RemakeWorkspaceCopy, model?: ModelDescriptor) {
  return { value: AUTO, label: model ? copy.autoPrefix + model.displayName : copy.noMatchingRecommendation,
    shortLabel: copy.auto, disabled: !model };
}

export function ScriptVideoModel({ models, defaultId, value, busy, onChange }: {
  models: ModelDescriptor[];
  defaultId: string;
  value?: string;
  busy: boolean;
  onChange: (id?: string) => void;
}) {
  const copy = useI18n().remakeWorkspace;
  return (
    <SelectDropdown size="sm" placement="top-start" searchableModel={{ defaultId: AUTO, historyKey: 'adapt-videoModel' }}
      ariaLabel={copy.videoModel} testId="adapt-source-video-model" value={value ?? AUTO}
      disabled={busy || !models.length} placeholder={models.length ? copy.chooseAModelAgain : copy.noModelsAvailable}
      options={[autoOption(copy, models.find(m => m.id === defaultId)), ...models.map(m => modelOption(m, copy))]}
      onValueChange={id => onChange(id === AUTO ? undefined : id)} />
  );
}

export function fitsScene(model: ModelDescriptor | undefined, durations: number[]) {
  const available = shootingDurations(model);
  return supportsTimedTakes(model) && durations.every(d => available.includes(d));
}

export function ProductionSettings({ list, value, onChange, locked, sourceLocked, busy, stage, sceneDurations, onOpenDraft, excluded, liveCast }: {
  list: Catalog;
  value: AdaptProductionConfig;
  onChange: (next: AdaptProductionConfig) => void;
  locked?: boolean;
  sourceLocked?: boolean;
  busy?: boolean;
  stage: 'draft' | 'prod';
  sceneDurations?: number[];
  onOpenDraft?: () => void;
  excluded?: string[];
  liveCast?: boolean;
}) {
  const portal = use(PortalContainer);
  const copy = useI18n().remakeWorkspace;
  const direct = Boolean(value.directVideo);
  const native = value.audioSyncMode === 'native';
  const video = list.videoModel.find(m => m.id === value.videoModel);
  const needsReplan = (m: ModelDescriptor) => !!sceneDurations && supportsTimedTakes(m) && !fitsScene(m, sceneDurations);
  const recommended = recommendProductionVideo(list.videoModel, {
    durations: sceneDurations, direct, liveCast, requireFrames: !direct, requireAudio: native,
    preferredId: value.videoModelMode === 'auto' ? video?.id : undefined, excluded,
  });
  const isExcluded = (id: string) => Boolean(excluded?.includes(id));
  const isModelIneligible = (m: ModelDescriptor) =>
    isExcluded(m.id) || (locked && native && !m.supportsAudioOutput) || (direct && !supportsDirectVideo(m)) ||
    (sourceLocked && !direct && requiresDirect(m)) || (!!sceneDurations && !supportsTimedTakes(m)) ||
    (needsReplan(m) && stage === 'prod');
  const currentExcluded = Boolean(video && isExcluded(video.id));
  const currentIneligible = Boolean(video && isModelIneligible(video));
  const defaults = productionDefaults(list);
  const showAuto = value.videoModelMode === 'auto' && video && !currentIneligible;
  // A paused auto plan may have a different recommendation. Leave both the
  // new recommendation and the current model available for explicit selection.
  const autoValue = recommended && recommended.id !== video?.id ? '' : AUTO;
  const selectedImg = findImageModel(list.imageModel, value.imageModel, value.imageProviderId);
  const selectedImgValue = selectedImg
    ? encodeImageModelChoice(selectedImg)
    : encodeImageModelChoice({ id: value.imageModel, providerId: value.imageProviderId });
  const defaultImgValue = encodeImageModelChoice({ id: defaults.imageModel, providerId: defaults.imageProviderId });
  const field = (key: 'imageModel' | 'videoModel' | 'audioModel', title: string) => (
    <div className="adp-setting-line">
      <span>{title}</span>
      <SelectDropdown size="sm" searchableModel={{
        defaultId: key === 'videoModel' ? AUTO : key === 'imageModel' ? defaultImgValue : defaults[key],
        historyKey: 'adapt-' + key,
      }} ariaLabel={title}
        testId={`adapt-${stage}-${key.replace('Model', '')}-model`}
        value={key === 'videoModel' && showAuto ? autoValue : key === 'imageModel' ? selectedImgValue : value[key]}
        disabled={busy || !list[key].length}
        placeholder={key === 'videoModel' && showAuto ? video.displayName : copy.noModelsAvailable}
        options={[...(key === 'videoModel' ? [autoOption(copy, recommended)] : []), ...list[key].map(m => {
          if (key === 'imageModel') return imageModelOption(m, copy, list.imageModel, list.providerNames);
          const option = modelOption(m, copy);
          if (key !== 'videoModel') return option;
          const replan = needsReplan(m);
          const excludedModel = isExcluded(m.id);
          return {
            ...option,
            label: excludedModel ? copy.notInPlanPrefix + option.label : replan ? copy.replanPrefix + option.label : option.label,
            disabled: isModelIneligible(m),
          };
        })]}
        onValueChange={id => {
          if (key === 'imageModel') {
            const decoded = decodeImageModelChoice(id);
            const picked = findImageModel(list.imageModel, decoded.imageModel, decoded.imageProviderId);
            onChange({
              ...value,
              imageModel: picked?.id ?? decoded.imageModel,
              imageProviderId: picked?.providerId ?? decoded.imageProviderId,
            });
            return;
          }
          const next: AdaptProductionConfig = { ...value, [key]: id };
          if (key === 'videoModel') {
            const model = id === AUTO ? recommended : list.videoModel.find(m => m.id === id);
            if (!model) return;
            next.videoModel = model.id;
            next.videoModelMode = id === AUTO ? 'auto' : 'fixed';
            if (!model?.supportsAudioOutput) next.audioSyncMode = 'tts';
            if (requiresDirect(model)) next.directVideo = true;
          }
          onChange(next);
        }}
      />
    </div>
  );
  return (
    <Popover>
      <PopoverTrigger render={
        <Button type="button" size="md" variant="ghost" disabled={busy} icon={<SlidersHorizontal size={14} />}
          data-testid={`adapt-${stage}-settings-btn`} aria-label={copy.modelsAndAudioSettings}>
          {showAuto && copy.autoPrefix}{video?.displayName || copy.modelSettings}{currentIneligible && copy.replaceModelSuffix}{direct && copy.textToVideoSuffix} · {native ? copy.nativeAudio : copy.dubbing}{value.burnSubtitles ? copy.burnedInSubtitles : ''}
        </Button>
      } />
      <PopoverContent container={portal} placement={stage === 'draft' ? 'top-start' : 'bottom-end'} arrow={false}
        sideOffset={8} positionerClassName="otv-od-positioner" className="otv-popover adp-production-settings">
        {(direct || (!sourceLocked && supportsDirectVideo(video))) && (
          <div className="adp-setting-line">
            <span>{copy.visuals}</span>
            <Tabs variant="pill" size="sm" value={direct ? 'direct' : 'frames'}
              onValueChange={v => onChange({ ...value, directVideo: v === 'direct' })}>
              <TabsList aria-label={copy.visualSource}><TabsIndicator />
                <TabsTrigger value="frames" disabled={busy || sourceLocked || requiresDirect(video)}>{copy.firstFrameToVideo}</TabsTrigger>
                <TabsTrigger value="direct" disabled={busy || sourceLocked || !supportsDirectVideo(video)}>{copy.textToVideo}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        )}
        {!direct && field('imageModel', copy.imageModel)}
        {field('videoModel', copy.videoModel)}
        <p className="adp-note">{!video ? copy.previousModelUnavailable :
          currentIneligible
            ? (currentExcluded ? copy.yourCurrentPlanDoesNotInclude(video.displayName) : copy.doesNotMatchTheseShootingSettings(video.displayName)) +
              (recommended ? copy.switchToAutoOrAnotherAvailable(recommended.displayName) : copy.chooseAnAvailableModelCompletedShots)
            : (showAuto ? copy.autoPrefix : copy.selectedModel) + video.displayName + copy.completedShotsWillBeKeptThe}</p>
        <div className="adp-setting-line">
          <span>{copy.audio}</span>
          <Tabs variant="pill" size="sm" value={value.audioSyncMode}
            onValueChange={v => onChange({ ...value, audioSyncMode: v === 'native' ? 'native' : 'tts' })}>
            <TabsList aria-label={copy.audioMode}><TabsIndicator />
              <TabsTrigger value="native" disabled={busy || locked || !video?.supportsAudioOutput}>{copy.nativeAudioAndVideo}</TabsTrigger>
              <TabsTrigger value="tts" disabled={busy || locked || !!sceneDurations}>{copy.separateDubbing}</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        {!native && field('audioModel', copy.dubbingModel)}
        <div className="adp-setting-line">
          <span>{copy.subtitles}</span>
          <Tabs variant="pill" size="sm" value={value.burnSubtitles ? 'on' : 'off'}
            onValueChange={v => onChange({ ...value, burnSubtitles: v === 'on' })}>
            <TabsList aria-label={copy.subtitles}><TabsIndicator />
              <TabsTrigger value="on" disabled={busy}>{copy.burnInSubtitles}</TabsTrigger>
              <TabsTrigger value="off" disabled={busy}>{copy.off}</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="adp-setting-line">
          <span>{copy.filmReview}</span>
          <Tabs variant="pill" size="sm" value={!value.autoFilmReview ? 'off' : value.autoRetake ? 'retake' : 'review'}
            onValueChange={v => onChange({ ...value, ...reviewOptions(v) })}>
            <TabsList aria-label={copy.automaticFilmReview}><TabsIndicator />
              <TabsTrigger value="off" disabled={busy}>{copy.off}</TabsTrigger>
              <TabsTrigger value="review" disabled={busy}>{copy.reviewOnly}</TabsTrigger>
              <TabsTrigger value="retake" disabled={busy}>{copy.reviewAndReshoot}</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <p className="adp-note">
          {reviewNotice(value, copy)}
          {sceneDurations ? copy.longestSegmentSContinuousPerformancesRequire(Math.max(...sceneDurations)) :
            locked ? copy.thisVersionAlreadyHasVideoOr :
            !video?.supportsAudioOutput ? copy.thisModelDoesNotAdvertiseNative :
            native ? copy.theVideoModelSpeaksTheLines : copy.dubbingIsGeneratedSeparatelyOriginalVideo}
          {stage === 'prod' ? copy.theModelAppliesToNewShots : ''}
        </p>
        {onOpenDraft && list.videoModel.some(needsReplan) && (
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onOpenDraft}
            data-testid="adapt-back-to-replan">{copy.returnToScriptToChangeModel}</Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
