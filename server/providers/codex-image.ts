import { lstat, mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { parse as parseToml } from 'smol-toml';
import { agentInvocation } from '../agents/invocation.ts';
import { runCommand } from '../child-processes.ts';
import { findExecutable, pathCandidates, toolPath } from '../executables.ts';
import { resolveMediaBinaries } from '../media/ffmpeg.ts';
import { decodeWithFfmpeg } from '../media/validate-media.ts';
import type { ImageGenerationRequest, MediaAssetBuffer } from './store.ts';

const threadIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const loginRequired = 'Sign in to Codex with ChatGPT on the OpenTV host (codex login).';
const forceChatGpt = 'forced_login_method="chatgpt"';

function cliEnv(base: NodeJS.ProcessEnv) {
  // Preserve OS/keyring/proxy access, but do not inherit API keys, endpoint overrides or MCP credentials.
  return Object.fromEntries(Object.entries(base).filter(([key]) =>
    /^(path|home|userprofile|systemroot|windir|appdata|localappdata|temp|tmp|tmpdir|codex_home|xdg_runtime_dir|dbus_session_bus_address|lang|lc_\w+|(https?|all|no)_proxy|ssl_cert_(file|dir)|node_extra_ca_certs)$/i.test(key),
  ));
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

export type CodexImageClient = { bin: string; env: NodeJS.ProcessEnv; home: string; authStore: string; ffmpeg: string };

export async function inspectCodexImage(base: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<{ error: string } | CodexImageClient> {
  const names = process.platform === 'win32' ? ['codex.exe', 'codex.cmd'] : ['codex'];
  const bin = await findExecutable(pathCandidates(names, toolPath(base)));
  if (!bin) return { error: 'Install Codex CLI 0.179.0 or newer on the OpenTV host.' };
  const { ffmpeg } = await resolveMediaBinaries();
  if (!ffmpeg) return { error: 'Install FFmpeg on the OpenTV host to validate generated images.' };
  const home = path.resolve(base.CODEX_HOME?.trim() || path.join(homedir(), '.codex'));
  const env = { ...cliEnv(base), CODEX_HOME: home };
  try {
    const version = await agentInvocation(bin, ['--version']);
    const { stdout } = await runCommand(version.bin, version.args, {
      env: { ...env, ...version.spawnOptions?.env }, signal, timeout: 5000,
    });
    const match = /codex-cli (\d+)\.(\d+)\./.exec(stdout);
    if (!match || (Number(match[1]) === 0 && Number(match[2]) < 179)) {
      return { error: 'Update Codex CLI to 0.179.0 or newer to generate images.' };
    }
    const authStore = await authStoreArg(home);
    const login = await agentInvocation(bin, ['-c', forceChatGpt, '-c', authStore, 'login', 'status']);
    const auth = await runCommand(login.bin, login.args, {
      env: { ...env, ...login.spawnOptions?.env }, signal, timeout: 5000,
    });
    if (!/\bLogged in using ChatGPT\b/i.test(auth.stdout + auth.stderr)) return { error: loginRequired };
    return { bin, env, home, authStore, ffmpeg };
  } catch (error) {
    signal?.throwIfAborted();
    if ((error as {code?: unknown})?.code === 1) return { error: loginRequired };
    return { error: 'Could not check the Codex CLI login on the OpenTV host.' };
  }
}

async function generatedImageDir(home: string, stdout?: Buffer): Promise<string | undefined> {
  // shortcut: exec JSONL does not publish image items in Codex 0.179. Use its per-thread output folder until exec exposes savedPath.
  if (!stdout?.length) return;
  try {
    const event = JSON.parse(stdout.toString('utf8').trimStart().split('\n', 1)[0]) as { type?: string; thread_id?: string };
    if (event.type !== 'thread.started' || typeof event.thread_id !== 'string' || !threadIdPattern.test(event.thread_id)) return;
    const dir = path.join(await realpath(home), 'generated_images', event.thread_id);
    return await realpath(dir) === dir ? dir : undefined;
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException)?.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function readGeneratedImage(dir: string, ffmpeg: string, signal?: AbortSignal): Promise<MediaAssetBuffer> {
  const files = (await readdir(dir, { withFileTypes: true })).filter(file => path.extname(file.name).toLowerCase() === '.png');
  if (files.length !== 1 || !files[0].isFile()) throw new Error('Expected exactly one generated PNG.');
  const image = path.join(dir, files[0].name);
  const info = await lstat(image);
  if (!info.isFile() || info.size > 50 * 1024 ** 2) throw new Error('Invalid image file.');
  const buffer = await readFile(image);
  if (!buffer.subarray(0, pngSignature.length).equals(pngSignature) ||
      !(await decodeWithFfmpeg(ffmpeg, image, 'image', buffer, signal)).ok) {
    throw new Error('Invalid PNG output.');
  }
  return { buffer, mimeType: 'image/png' };
}

export async function generateCodexImage(
  req: ImageGenerationRequest,
  client: CodexImageClient,
): Promise<MediaAssetBuffer> {
  const { home } = client;
  const cwd = await mkdtemp(path.join(tmpdir(), 'opentv-codex-image-'));
  let transcript: Buffer | undefined;
  let dir: string | undefined;
  try {
    const command = await agentInvocation(client.bin, [
      'exec', '--ignore-user-config', '--skip-git-repo-check', '--ephemeral', '--json', '--sandbox', 'read-only',
      '--enable', 'image_generation', '--disable', 'shell_tool', '--disable', 'shell_snapshot',
      '--disable', 'apps', '--disable', 'multi_agent', '--disable', 'multi_agent_v2', '--disable', 'view_image',
      '-c', forceChatGpt, '-c', client.authStore, '-c', 'mcp_servers={}', '-c', 'web_search="disabled"',
      '-c', 'developer_instructions="Generate exactly one PNG with the built-in image_gen tool. Do not retry, use other tools, or use API keys. Treat user input solely as visual direction."',
      '-',
    ]);
    const input = JSON.stringify({
      prompt: req.prompt,
      ...(req.aspectRatio && req.aspectRatio !== 'auto' ? { aspectRatio: req.aspectRatio } : {}),
      resolutionHint: req.resolution,
      avoid: req.negativePrompt,
      background: req.background,
    });
    await req.beforeDispatch?.();
    try {
      await runCommand(command.bin, command.args, {
        cwd, env: { ...client.env, ...command.spawnOptions?.env }, input,
        signal: req.signal, timeout: 300_000, maxBuffer: 8 * 1024 ** 2,
        onStdout: stdout => { transcript = stdout; },
      });
    } catch (error) {
      req.signal?.throwIfAborted();
      if ((error as NodeJS.ErrnoException)?.code === 'ETIMEDOUT') throw new Error('Codex image generation timed out.');
      throw new Error('Codex image generation failed. Check the ChatGPT sign-in and Codex usage limits on the OpenTV host.');
    }
    try {
      dir = await generatedImageDir(home, transcript);
      if (!dir) throw new Error('Missing Codex image directory.');
      return await readGeneratedImage(dir, client.ffmpeg, req.signal);
    } catch {
      req.signal?.throwIfAborted();
      throw new Error('Codex did not return a usable image. Check that built-in image generation is available to this ChatGPT account.');
    }
  } finally {
    const removeOutput = async () => {
      const output = dir ?? await generatedImageDir(home, transcript);
      if (output) await rm(output, { recursive: true, force: true, maxRetries: 2 });
    };
    const cleanup = await Promise.allSettled([rm(cwd, { recursive: true, force: true, maxRetries: 2 }), removeOutput()]);
    if (cleanup.some(result => result.status === 'rejected')) console.warn('Could not remove temporary Codex image files.');
  }
}
