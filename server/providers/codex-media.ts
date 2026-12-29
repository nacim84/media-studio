import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { parse as parseToml } from 'smol-toml';
import {
  CODEX_IMAGE_MODEL_ID, CODEX_IMAGE_PROVIDER_ID, CODEX_VIDEO_MODEL_ID, CODEX_VIDEO_PROVIDER_ID,
  CODEX_VIDEO_MODES, ASTRA_SCENE_MODEL_ID, ASTRA_SCENE_PROVIDER_ID, ASTRA_SCENE_SPEC,
  ASTRA_IMAGE_MODEL_ID, ASTRA_IMAGE_PROVIDER_ID,
} from '../../shared/local-agent-models.ts';
import { ASTRA_DURATIONS, ASTRA_RESOLUTIONS, CODEX_VIDEO_DIMENSIONS, CODEX_VIDEO_DURATIONS } from '../../shared/codex-video-inputs.ts';
import { normalizeImageMode, normalizeVideoMode } from '../../shared/node-validation.ts';
import type { ModelDescriptor, ModelModality, ProviderConfig } from '../../shared/types.ts';
import { agentInvocation } from '../agents/invocation.ts';
import { runCommand } from '../child-processes.ts';
import { findExecutable, pathCandidates, toolPath } from '../executables.ts';
import { resolveMediaBinaries } from '../media/ffmpeg.ts';
import { MissingProviderCredentialsError, ModelUnavailableError } from './errors.ts';
import type { ResolveModelContext } from './store.ts';

const loginRequired = 'Sign in to Codex with ChatGPT on the OpenTV host (codex login).';
const forceChatGpt = 'forced_login_method="chatgpt"';
const missingVideoTools = 'Install ffprobe on the OpenTV host to use Codex Video.';
const imageProvider = { id: CODEX_IMAGE_PROVIDER_ID, name: 'Codex', kind: 'local-agent', enabled: true } satisfies ProviderConfig;
const videoProvider = { ...imageProvider, id: CODEX_VIDEO_PROVIDER_ID };
const astraProvider = { ...imageProvider, id: ASTRA_SCENE_PROVIDER_ID };
const previewProvider = { ...imageProvider, id: ASTRA_IMAGE_PROVIDER_ID };
const imageModel = {
  id: CODEX_IMAGE_MODEL_ID, name: 'Codex Image', displayName: 'Codex Image',
  providerId: imageProvider.id, providerKind: imageProvider.kind, modality: 'image',
  categories: ['local-agent', 'text-to-image'], supportedModes: ['text-to-image'], supportsReferenceImages: false,
  description: 'Text to Image via Codex CLI, using your ChatGPT plan.',
  priceLabel: 'ChatGPT', costTier: 'standard', estimatedSeconds: 90,
} satisfies ModelDescriptor;
const videoModel = {
  id: CODEX_VIDEO_MODEL_ID, name: 'Codex / Astra Local Video', displayName: 'Codex / Astra Local Video',
  providerId: videoProvider.id, providerKind: videoProvider.kind, modality: 'video',
  categories: ['local-agent', ...CODEX_VIDEO_MODES], supportedModes: [...CODEX_VIDEO_MODES],
  description: 'GPT-6.3 Astra plans a local edit of one image or clip. FFmpeg renders it without new footage or audio.',
  priceLabel: 'ChatGPT', costTier: 'standard', estimatedSeconds: 45, supportsAudioOutput: false,
  supportsFirstLastFrame: false, supportsReferenceImages: false,
  capabilities: {
    durations: CODEX_VIDEO_DURATIONS, defaultDuration: 5, resolutions: ['720p'], defaultResolution: '720p',
    aspectRatios: Object.keys(CODEX_VIDEO_DIMENSIONS), defaultAspectRatio: '16:9', maxInputImages: 1,
  },
} satisfies ModelDescriptor;

const astraSize = {
  resolutions: [ASTRA_SCENE_SPEC.resolution], defaultResolution: ASTRA_SCENE_SPEC.resolution,
  aspectRatios: [ASTRA_SCENE_SPEC.aspectRatio], defaultAspectRatio: ASTRA_SCENE_SPEC.aspectRatio,
};
const previewModel = {
  ...imageModel, id: ASTRA_IMAGE_MODEL_ID, providerId: previewProvider.id,
  name: 'Codex / Astra Blender Image', displayName: 'Codex / Astra Blender Image',
  description: 'Render the first frame as a PNG with embedded 3D scene data. Use the original PNG in Astra Blender Scene to animate it.',
  capabilities: { ...astraSize, maxInputImages: 0 },
} satisfies ModelDescriptor;
const astraModel = {
  ...videoModel,
  id: ASTRA_SCENE_MODEL_ID, providerId: astraProvider.id,
  name: 'Codex / Astra Blender Scene', displayName: 'Codex / Astra Blender Scene',
  description: 'Plan from text or animate the original Astra Blender PNG using its saved motion, without a new prompt or model call.',
  categories: ['local-agent', 'text-to-video', 'image-to-video'], supportedModes: ['text-to-video', 'image-to-video'], estimatedSeconds: 600,
  capabilities: {
    durations: [ASTRA_SCENE_SPEC.duration], defaultDuration: ASTRA_SCENE_SPEC.duration,
    ...astraSize, maxInputImages: 1,
  },
} satisfies ModelDescriptor;

async function astraCatalogModel(model: ModelDescriptor, queue?: string): Promise<ModelDescriptor> {
  const version = await (await import('./astra-scene.ts')).astraWorkerVersion(queue, model.id === ASTRA_IMAGE_MODEL_ID);
  if (!version) {
    const reason = 'Start the isolated Astra Blender render worker on the OpenTV host.';
    return { ...model, available: false, disabledReason: reason, unavailableReason: reason };
  }
  if (version === 1) return { ...model, available: true };
  return { ...model, available: true, capabilities: {
    ...model.capabilities, resolutions: ASTRA_RESOLUTIONS, aspectRatios: Object.keys(CODEX_VIDEO_DIMENSIONS),
    ...(model.modality === 'video' && { durations: ASTRA_DURATIONS }),
  } };
}

async function authStoreArg(home: string) {
  try {
    const { cli_auth_credentials_store: store } = parseToml(await readFile(path.join(home, 'config.toml'), 'utf8'));
    if (store === 'keyring' || store === 'auto' || store === 'ephemeral') return `cli_auth_credentials_store="${store}"`;
    if (store !== undefined && store !== 'file') throw new Error('Unsupported Codex credentials store.');
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error;
  }
  return 'cli_auth_credentials_store="file"';
}

export type CodexMediaClient = { bin: string; env: NodeJS.ProcessEnv; home: string; authStore: string; ffmpeg: string; ffprobe?: string; astraQueue?: string };

async function inspectCodexMedia(base: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<{ error: string } | CodexMediaClient> {
  const names = process.platform === 'win32' ? ['codex.exe', 'codex.cmd'] : ['codex'];
  const bin = await findExecutable(pathCandidates(names, toolPath(base)));
  if (!bin) return { error: 'Install Codex CLI 0.179.0 or newer on the OpenTV host.' };
  const { ffmpeg, ffprobe } = await resolveMediaBinaries();
  if (!ffmpeg) return { error: 'Install FFmpeg on the OpenTV host to use Codex media models.' };
  const home = path.resolve(base.CODEX_HOME?.trim() || path.join(homedir(), '.codex'));
  // Preserve OS/keyring/proxy access, but not API keys, endpoint overrides or MCP credentials.
  const env = { ...Object.fromEntries(Object.entries(base).filter(([key]) =>
    /^(path|home|userprofile|systemroot|windir|appdata|localappdata|temp|tmp|tmpdir|codex_home|xdg_runtime_dir|dbus_session_bus_address|lang|lc_\w+|(https?|all|no)_proxy|ssl_cert_(file|dir)|node_extra_ca_certs)$/i.test(key),
  )), CODEX_HOME: home };
  try {
    const version = await agentInvocation(bin, ['--version']);
    const { stdout } = await runCommand(version.bin, version.args, {
      env: { ...env, ...version.spawnOptions?.env }, signal, timeout: 5000,
    });
    const match = /codex-cli (\d+)\.(\d+)\./.exec(stdout);
    if (!match || (Number(match[1]) === 0 && Number(match[2]) < 179)) {
      return { error: 'Update Codex CLI to 0.179.0 or newer to use Codex media models.' };
    }
    const authStore = await authStoreArg(home);
    const login = await agentInvocation(bin, ['-c', forceChatGpt, '-c', authStore, 'login', 'status']);
    const auth = await runCommand(login.bin, login.args, {
      env: { ...env, ...login.spawnOptions?.env }, signal, timeout: 5000,
    });
    if (!/\bLogged in using ChatGPT\b/i.test(auth.stdout + auth.stderr)) return { error: loginRequired };
    return { bin, env, home, authStore, ffmpeg, ffprobe };
  } catch (error) {
    signal?.throwIfAborted();
    if ((error as {code?: unknown})?.code === 1) return { error: loginRequired };
    return { error: 'Could not check the Codex CLI login on the OpenTV host.' };
  }
}

export async function listCodexMedia(base: NodeJS.ProcessEnv, opts: { modality?: ModelModality; providerId?: string; signal?: AbortSignal }): Promise<ModelDescriptor[]> {
  const models = [imageModel, videoModel, ...(base.OPENTV_ASTRA_SCENE_QUEUE ? [previewModel, astraModel] : [])].filter(model =>
    (!opts.modality || opts.modality === model.modality) && (!opts.providerId || opts.providerId === model.providerId));
  if (!models.length) return [];
  const client = await inspectCodexMedia(base, opts.signal);
  return Promise.all(models.map(async model => {
    const reason = 'error' in client ? client.error : model.modality === 'video' && !client.ffprobe ? missingVideoTools : undefined;
    if (!reason && (model === astraModel || model === previewModel)) return astraCatalogModel(model, base.OPENTV_ASTRA_SCENE_QUEUE);
    return { ...model, ...(reason
      ? { available: false, disabledReason: reason, unavailableReason: reason }
      : { available: true }) };
  }));
}

export async function resolveCodexMedia(rawId: string, modality: ModelModality, providerId: string | undefined,
  context: ResolveModelContext | undefined, base: NodeJS.ProcessEnv | undefined, signal?: AbortSignal) {
  const preview = rawId === ASTRA_IMAGE_MODEL_ID;
  const image = preview || rawId === CODEX_IMAGE_MODEL_ID;
  const astra = rawId === ASTRA_SCENE_MODEL_ID;
  const model = preview ? previewModel : image ? imageModel : astra ? astraModel : videoModel;
  const provider = preview ? previewProvider : image ? imageProvider : astra ? astraProvider : videoProvider;
  if (!base || modality !== model.modality || ((providerId || context?.requireProvider) && providerId !== provider.id)) {
    throw new ModelUnavailableError(rawId, `${model.name} is unavailable for this request. No fallback is authorized.`);
  }
  if (image && (normalizeImageMode(context?.mode, rawId) !== 'text-to-image' ||
      context?.hasReferenceImages || context?.consistencyImagePaths?.length)) {
    throw new ModelUnavailableError(rawId, 'Codex Image supports text-to-image only. Remove image inputs or choose another model.');
  }
  if (!image) {
    const mode = normalizeVideoMode(context?.mode, rawId, context?.hasFirstFrame);
    const sceneInput = mode === 'image-to-video' ? context?.hasFirstFrame !== false : mode === 'text-to-video' && !context?.hasFirstFrame;
    if (astra ? !sceneInput || context?.hasLastFrame || context?.hasReferenceImages ||
      context?.hasVideoInput || context?.hasAudioInput : !CODEX_VIDEO_MODES.some(item => item === mode)) {
      throw new ModelUnavailableError(rawId, astra ? 'Astra / Blender needs text without input media or one original Astra Blender PNG as the first frame.'
        : 'Codex Video supports Image to Video and Video Edit only.');
    }
  }
  const codex = await inspectCodexMedia(base, signal);
  if ('error' in codex) throw new MissingProviderCredentialsError(codex.error);
  if (!image && !codex.ffprobe) throw new MissingProviderCredentialsError(missingVideoTools);
  if (astra || preview) {
    codex.astraQueue = base.OPENTV_ASTRA_SCENE_QUEUE;
    const resolved = await astraCatalogModel(model, codex.astraQueue);
    if (resolved.unavailableReason) throw new ModelUnavailableError(rawId, resolved.unavailableReason);
    return { model: resolved, provider, codex };
  }
  return { model, provider, codex };
}

export function codexMediaArgs(client: CodexMediaClient, imageGeneration: boolean) {
  return [
    'exec', '--ignore-user-config', '--skip-git-repo-check', '--ephemeral', '--json', '--sandbox', 'read-only',
    imageGeneration ? '--enable' : '--disable', 'image_generation', '--disable', 'shell_tool', '--disable', 'shell_snapshot',
    '--disable', 'apps', '--disable', 'multi_agent', '--disable', 'multi_agent_v2', '--disable', 'view_image',
    '-c', forceChatGpt, '-c', client.authStore, '-c', 'mcp_servers={}', '-c', 'web_search="disabled"',
  ];
}
