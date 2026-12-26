import { useMemo } from 'react';
import { selectTextModels } from '@/platform/models';
import type { CanvasDocument, CanvasNode } from '@shared/types';
import { CODEX_IMAGE_MODEL_ID } from '@shared/local-agent-models';
import { useAppStore } from '@/store/useAppStore';
import {
  evaluateCanvasNodeAvailability,
  type NodeModelAvailability,
} from './nodeModelAvailability';

export function useNodeAvailabilityEvaluator(forExecution = false) {
  const models = useAppStore(s => s.models);
  const providers = useAppStore(s => s.providers);
  const localAgents = useAppStore(s => s.localAgents);
  const allLocalAgents = useAppStore(s => s.allLocalAgents);
  const accountStatus = useAppStore(s => s.accountStatus);
  const standalone = useAppStore(s => s.standalone);
  const modelsLoaded = useAppStore(s => s.modelsLoaded);
  const modelsStatus = useAppStore(s => s.modelsStatus);
  const modelWarnings = useAppStore(s => s.modelWarnings);
  const defaultTextModel = useAppStore(s => s.userSettings.defaultModels?.text);
  const modelDefaults = useAppStore(s => s.modelDefaults);
  const locale = useAppStore(s => s.locale);

  return useMemo(() => {
    const discoveredAgents = allLocalAgents.length > 0 ? allLocalAgents : localAgents;
    const textSelection = selectTextModels(
      models,
      providers,
      Boolean(accountStatus?.signedIn),
      defaultTextModel,
      undefined,
      undefined,
      { native: true, hostDefaults: standalone ? undefined : modelDefaults },
    );
    return (node: CanvasNode, canvas?: CanvasDocument): NodeModelAvailability =>
      evaluateCanvasNodeAvailability({
        forExecution,
        node,
        canvas,
        models,
        textModels: textSelection.textModels,
        selectedTextModelId: textSelection.selectedModelId,
        localAgents: discoveredAgents,
        providers,
        accountStatus,
        standalone,
        modelsLoaded,
        modelsStatus,
        modelWarnings,
        locale,
        isZh: locale === 'zh-CN',
      });
  }, [
    forExecution,
    models,
    providers,
    localAgents,
    allLocalAgents,
    accountStatus,
    standalone,
    modelsLoaded,
    modelsStatus,
    modelWarnings,
    defaultTextModel,
    modelDefaults,
    locale,
  ]);
}

export function useMissingAccountModel() {
  const evaluate = useNodeAvailabilityEvaluator();
  return useMemo(
    () => (node: CanvasNode) => {
      const result = evaluate(node);
      return result.ready ? undefined : result.kind;
    },
    [evaluate],
  );
}

export function useNodeRunAvailability(node: CanvasNode): NodeModelAvailability {
  const evaluate = useNodeAvailabilityEvaluator(true);
  const canvas = useAppStore(s => node.data.model?.trim() === CODEX_IMAGE_MODEL_ID ? s.getActiveCanvas() : undefined);
  return useMemo(() => evaluate(node, canvas), [evaluate, node, canvas]);
}
