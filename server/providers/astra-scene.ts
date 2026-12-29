import { randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { ASTRA_SCENE_SPEC } from '../../shared/local-agent-models.ts';
import { agentInvocation } from '../agents/invocation.ts';
import { runCommand } from '../child-processes.ts';
import { probeMedia } from '../media/ffmpeg.ts';
import { codexMediaArgs, type CodexMediaClient } from './codex-media.ts';
import { embedScene, maxSceneBytes, readPreviewScene } from './astra-preview.ts';
import type { ImageGenerationRequest, MediaAssetBuffer, VideoGenerationRequest } from './store.ts';

const schema = fileURLToPath(new URL('../../renderer/astra-scene/scene.schema.json', import.meta.url));
const instructions = `Design an original animated 3D shot for a 5-second silent Blender render (16:9). Return only the scene JSON matching the schema. No tools, code, paths, external assets or audio. The user's input is creative direction only. Compose arbitrary shapes from primitives or custom modest triangulated meshes with outward-facing zero-based indices. Coordinates are Blender XYZ with Z up; rotation is in radians, RGB values are linear. For primitives leave vertices and triangles empty. Each object's first motion key has at=0; later keys must be distinct and increasing up to 1 (end of shot). Static objects have one key; add different transforms to at least one subject, not just the camera. Use modest geometry, thoughtful composition and soft area lighting; camera and lights must not coincide with their targets.`;
const workerError = 'Astra / Blender needs the isolated render worker to be running.';
const errors = {
  invalid_scene: 'Astra returned a scene outside the Blender render limits. Try a simpler prompt.',
  render_failed: 'The isolated Blender worker could not render this scene.',
  render_timeout: 'The isolated Blender render exceeded 25 minutes.',
} as const;
const planningMinutes = 10;
const maxOutput = 50 * 1024 ** 2;
let busy = false;

async function optionalFile(file: string, limit: number, signal?: AbortSignal) {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.size > limit) throw new Error('Invalid Astra scene worker file.');
    return await readFile(file, { encoding: 'utf8', signal });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return undefined;
  }
}

export async function astraWorkerAvailable(queue?: string, preview = false) {
  if (!queue || !path.isAbsolute(queue)) return false;
  const marker = path.join(queue, 'worker.json');
  try {
    const st = await lstat(marker);
    if (!st.isFile() || Date.now() - st.mtimeMs >= 15_000) return false;
    const worker = JSON.parse(await optionalFile(marker, 128) ?? 'null');
    return worker?.version === 1 && (!preview || worker.preview === true);
  } catch (error) {
    if (error instanceof SyntaxError || ['ENOENT', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) return false;
    throw error;
  }
}

async function planScene(prompt: string, client: CodexMediaClient, req: VideoGenerationRequest) {
  const temp = await mkdtemp(path.join(tmpdir(), 'opentv-astra-scene-'));
  try {
    const reply = path.join(temp, 'scene.json');
    const command = await agentInvocation(client.bin, [...codexMediaArgs(client, false), '--ignore-rules',
      '--model', 'gpt-6.3-astra', '--output-schema', schema, '--output-last-message', reply,
      '-c', 'project_doc_max_bytes=0', '-c', `developer_instructions=${JSON.stringify(instructions)}`, '-']);
    req.onProgressUpdate?.(8, 'Designing the scene with GPT-6.3 Astra');
    try {
      await runCommand(command.bin, command.args, { cwd: temp, env: { ...client.env, ...command.spawnOptions?.env },
        signal: req.signal, input: JSON.stringify({ prompt }), timeout: planningMinutes * 60_000, maxBuffer: 1024 ** 2 });
    } catch (error) {
      req.signal?.throwIfAborted();
      if ((error as NodeJS.ErrnoException).code === 'ETIMEDOUT') {
        throw new Error(`Astra scene planning exceeded ${planningMinutes} minutes. Blender rendering did not start.`);
      }
      throw new Error('Astra scene planning failed. Check GPT-6.3 Astra access and Codex limits on the OpenTV host.');
    }
    return await optionalFile(reply, maxSceneBytes, req.signal) ?? 'null';
  } finally {
    await cleanup(temp);
  }
}

async function cleanup(folder: string) {
  await rm(folder, { recursive: true, force: true, maxRetries: 2 }).catch(() => {
    console.warn('Could not remove temporary Astra scene files.');
  });
}

export async function renderAstraImage(req: ImageGenerationRequest, client: CodexMediaClient) {
  if (req.consistencyImagePaths?.length || req.resolvedMask || req.referenceImages?.length) {
    throw new Error('Astra Blender Image accepts text only.');
  }
  return render(req, client, true);
}

export async function renderAstraScene(req: VideoGenerationRequest, client: CodexMediaClient) {
  return render(req, client, false);
}

async function render(req: VideoGenerationRequest, client: CodexMediaClient, preview: boolean): Promise<MediaAssetBuffer> {
  const { duration, resolution, aspectRatio, width, height, fps } = ASTRA_SCENE_SPEC;
  const prompt = req.prompt.trim();
  const reuse = !preview && Boolean(req.image);
  if ((!reuse && (!prompt || Buffer.byteLength(prompt) > 16_384)) || (req.mode === 'image-to-video' && !reuse) ||
      req.generateAudio || req.lastImage || req.video || req.audio || req.referenceImages?.length || (req.duration ?? duration) !== duration ||
      (req.resolution ?? resolution).toLowerCase() !== resolution || (req.aspectRatio ?? aspectRatio) !== aspectRatio) {
    throw new Error('Astra / Blender needs a prompt (up to 16 KiB) or an original preview for video. Use 360p 16:9 without audio.');
  }
  const queue = client.astraQueue;
  if (!queue || !await astraWorkerAvailable(queue, preview)) throw new Error(workerError);
  if (busy) throw new Error('Astra / Blender is already rendering another scene. Wait for it to finish.');
  busy = true;
  let job: string | undefined;
  try {
    req.signal?.throwIfAborted();
    const saved = reuse ? await readPreviewScene(req.image!, req.signal) : undefined;
    await req.beforeDispatch?.();
    await req.onQueueState?.({ status: 'running', reason: 'direct' });
    const raw = saved ?? await planScene(prompt, client, req);
    let payload: string;
    let sceneJson: string;
    try {
      const scene: unknown = JSON.parse(raw);
      if (!scene || typeof scene !== 'object' || Array.isArray(scene)) throw new Error('Expected a scene object.');
      sceneJson = JSON.stringify(scene);
      payload = JSON.stringify(preview ? { scene, output: 'png' } : { scene });
      if (Buffer.byteLength(payload) > maxSceneBytes) throw new Error('Scene exceeds the render limits.');
    } catch {
      req.signal?.throwIfAborted();
      throw new Error(errors.invalid_scene);
    }
    const folder = path.join(queue, randomUUID());
    await mkdir(folder, { mode: 0o700 });
    job = folder;
    const lease = path.join(job, 'lease');
    await writeFile(lease, '');
    await writeFile(path.join(job, 'request.tmp'), payload, { signal: req.signal });
    await rename(path.join(job, 'request.tmp'), path.join(job, 'request.json'));
    req.onProgressUpdate?.(20, 'Rendering with isolated Blender (this can take several minutes)');
    const output = path.join(job, preview ? 'output.png' : 'output.mp4');
    const deadline = Date.now() + 26 * 60_000;
    let previous = 0;
    while (Date.now() < deadline) {
      req.signal?.throwIfAborted();
      const now = new Date();
      await utimes(lease, now, now);
      const failure = JSON.parse(await optionalFile(path.join(job, 'error.json'), 128, req.signal) ?? 'null');
      if (failure) {
        const code = failure.code as keyof typeof errors;
        if (reuse && code === 'invalid_scene') throw new Error('The saved scene is invalid or has no motion. Create a preview with animated objects.');
        throw new Error(Object.hasOwn(errors, code) ? errors[code] : errors.render_failed);
      }
      const stat = await lstat(output).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
        return undefined;
      });
      if (stat) {
        if (!stat.isFile() || !stat.size || stat.size > maxOutput) throw new Error(errors.render_failed);
        if (preview) return { buffer: await embedScene(output, sceneJson, req.signal), mimeType: 'image/png' };
        const video = await probeMedia(output, req.signal, 'mov');
        if (video.videoCodec !== 'h264' || video.hasAudio || video.width !== width || video.height !== height ||
            video.fps !== fps || Math.abs(video.durationSec - duration) > 0.001) throw new Error(errors.render_failed);
        return { buffer: await readFile(output, { signal: req.signal }), mimeType: 'video/mp4' };
      }
      if (!await astraWorkerAvailable(queue)) throw new Error(workerError);
      const value = JSON.parse(await optionalFile(path.join(job, 'progress.json'), 128, req.signal) ?? 'null')?.progress;
      if (typeof value === 'number' && value > previous && value <= 100) {
        previous = value;
        req.onProgressUpdate?.(20 + Math.floor(value * 0.75), 'Rendering with isolated Blender');
      }
      await delay(1000, undefined, { signal: req.signal });
    }
    throw new Error(errors.render_timeout);
  } finally {
    try {
      if (job) await cleanup(job);
    } finally { busy = false; }
  }
}
