import type { LocalAgentInfo, ModelDescriptor } from './types.ts';
import { buildLocalCodingAgentModelId, isLocalCodingAgentIdSupportedForNodeText, LOCAL_CODING_AGENT_PROVIDER_ID } from './local-agent-models.ts';

function localAgentToModelDescriptor(agent: LocalAgentInfo): ModelDescriptor {
  const modelId = buildLocalCodingAgentModelId(agent.id);
  const installed = Boolean(agent.installed);
  return {
    id: modelId,
    name: agent.label,
    displayName: agent.label,
    providerId: LOCAL_CODING_AGENT_PROVIDER_ID,
    providerKind: 'local-agent',
    modality: 'text',
    categories: ['local-agent', 'coding-agent', 'text'],
    description: agent.description || `${agent.label} local coding agent CLI`,
    costTier: 'standard',
    priceUsd: 0,
    priceLabel: '$0',
    estimatedSeconds: 12,
    available: installed,
    ...(!installed ? { disabledReason: 'Local CLI not installed' } : {}),
  };
}

export function buildLocalCodingAgentModels(
  agents: readonly LocalAgentInfo[],
  options: { includeUnavailable?: boolean } = {},
): ModelDescriptor[] {
  const out: ModelDescriptor[] = [];
  const seen = new Set<string>();
  for (const agent of agents) {
    if (!agent?.id || !isLocalCodingAgentIdSupportedForNodeText(agent.id, agent)) continue;
    if (!options.includeUnavailable && !agent.installed) continue;
    const model = localAgentToModelDescriptor(agent);
    if (!model.id || seen.has(model.id)) continue;
    seen.add(model.id);
    out.push(model);
  }
  return out;
}
