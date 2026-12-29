import { LOCAL_SFX_MODEL_ID, LOCAL_SFX_PROVIDER_ID } from '../../shared/local-agent-models.ts';
import presets from '../../shared/local-sfx-presets.json' with { type: 'json' };
import { NodeValidationError, normalizeAudioMode } from '../../shared/node-validation.ts';
import type { ModelDescriptor, ProviderConfig } from '../../shared/types.ts';
import { monoWav } from '../media/mono-wav.ts';
import type { AudioGenerationRequest, ResolveModelContext } from './store.ts';

const provider = { id: LOCAL_SFX_PROVIDER_ID, name: 'Local SFX', kind: 'local-agent', enabled: true } satisfies ProviderConfig;
export const sfxModel = {
  id: LOCAL_SFX_MODEL_ID, name: provider.name, displayName: provider.name,
  providerId: provider.id, providerKind: provider.kind, modality: 'audio', available: true,
  categories: ['TEXT-TO-SFX'], supportedModes: ['text-to-sfx'], supportsAudioOutput: true,
  description: 'Offline WAV. Enter one preset: whoosh, impact or click.',
  costTier: 'standard', priceLabel: '$0', estimatedSeconds: 1,
  capabilities: { durations: [0.1, 0.25, 0.5, 1, 2, 3], defaultDuration: 1, maxTextLength: 16 },
} satisfies ModelDescriptor;

export function resolveLocalSfx(id: string, modality: string, channel?: string, context?: ResolveModelContext) {
  if (id !== sfxModel.id || modality !== 'audio' || (channel && channel !== provider.id) ||
      (context?.mode && normalizeAudioMode(context.mode) !== 'text-to-sfx') ||
      (context?.audioTrackKind && context.audioTrackKind !== 'sfx')) {
    throw new NodeValidationError('Select Local SFX in sound effects mode. No fallback is authorized.');
  }
  return { model: sfxModel, provider };
}

export async function renderLocalSfx(req: AudioGenerationRequest) {
  req.signal?.throwIfAborted();
  const name = req.prompt.trim().toLowerCase();
  const effect = Object.entries(presets).find(([, aliases]) => aliases.includes(name))?.[0];
  const duration = req.duration ?? sfxModel.capabilities.defaultDuration;
  if (!effect || req.voice?.trim() || !sfxModel.capabilities.durations.includes(duration)) {
    throw new NodeValidationError('Local SFX expects whoosh, impact or click, a supported duration and no voice.');
  }
  await req.beforeDispatch?.();
  req.signal?.throwIfAborted();
  const rate = 44_100;
  const frames = Math.round(duration * rate);
  const buffer = monoWav(rate, frames);
  // Fixed noise seed so a take is reproducible without storing a sample library.
  let seed = 173;
  let low = 0;
  for (let i = 0; i < frames; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    const t = i / rate;
    const x = i / (frames - 1);
    const fade = Math.min(1, (frames - 1 - i) / 220);
    let sample: number;
    if (effect === 'whoosh') {
      const swell = Math.sin(Math.PI * x) ** 2;
      low += (noise - low) * (0.03 + 0.35 * swell);
      sample = low * swell;
    } else if (effect === 'impact') {
      const phase = 2 * Math.PI * (54 * t + 2.4 * (1 - Math.exp(-65 * t)));
      sample = (0.72 * Math.sin(phase) + 0.28 * noise * Math.exp(-55 * t)) * Math.exp(-6 * x);
    } else {
      sample = (0.6 * Math.sin(2 * Math.PI * 2300 * t) + 0.4 * noise) * Math.exp(-t * 210);
    }
    buffer.writeInt16LE(Math.round(26_000 * sample * fade), 44 + i * 2);
  }
  return { buffer, mimeType: 'audio/wav' };
}
