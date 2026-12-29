import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import { ASTRA_RESOLUTIONS, astraSpec } from '../../shared/codex-video-inputs.ts';
import { validateProviderMediaInput } from '../media/validate-media.ts';

export const maxSceneBytes = 256 * 1024;
const maxPngBytes = 5 * 1024 * 1024;
const pngHeader = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const afterHeader = 33;
const invalid = 'Use the original, unedited Astra Blender PNG. Other images do not contain a reusable scene.';

async function previewPng(input: string | Buffer, signal?: AbortSignal) {
  if (typeof input === 'string') {
    if (!path.isAbsolute(input)) throw new Error(invalid);
    const info = await lstat(input);
    if (!info.isFile() || info.size > maxPngBytes) throw new Error(invalid);
  }
  const png = typeof input === 'string' ? await readFile(input, { signal }) : input;
  if (png.length < 57 || png.length > maxPngBytes || !png.subarray(0, 16).equals(pngHeader)) throw new Error(invalid);
  return png;
}

// Private, unsafe-to-copy PNG chunk immediately after IHDR. Keep the scene with its take, never the prompt.
export async function embedScene(file: string, scene: string, spec: { width: number; height: number }, signal?: AbortSignal) {
  const png = await previewPng(file, signal);
  if (png.readUInt32BE(16) !== spec.width || png.readUInt32BE(20) !== spec.height) throw new Error('Unexpected Blender preview dimensions.');
  await validateProviderMediaInput(png, 'image', { signal });
  const data = Buffer.from(scene);
  const chunk = Buffer.alloc(16 + data.length);
  chunk.writeUInt32BE(data.length + 4);
  chunk.write('otSC', 4);
  chunk.writeUInt32BE(crc32(png), 8);
  data.copy(chunk, 12);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  if (png.length + chunk.length > maxPngBytes) throw new Error(invalid);
  return Buffer.concat([png.subarray(0, afterHeader), chunk, png.subarray(afterHeader)]);
}

export async function readPreviewScene(input: string | Buffer, aspectRatio: string, signal?: AbortSignal) {
  const png = await previewPng(input, signal);
  const body = png.subarray(afterHeader);
  const end = 8 + body.readUInt32BE(0);
  if (end <= 12 || end > maxSceneBytes + 12 || end + 4 > body.length || body.toString('latin1', 4, 8) !== 'otSC' ||
      crc32(body.subarray(4, end)) !== body.readUInt32BE(end) ||
      crc32(body.subarray(end + 4), crc32(png.subarray(0, afterHeader))) !== body.readUInt32BE(8)) throw new Error(invalid);
  if (!ASTRA_RESOLUTIONS.some(size => {
    const spec = astraSpec(aspectRatio, size);
    return spec && png.readUInt32BE(16) === spec.width && png.readUInt32BE(20) === spec.height;
  })) throw new Error('Choose the same aspect ratio as the original Astra Blender PNG.');
  await validateProviderMediaInput(png, 'image', { signal });
  // Checksums detect edits, not trust: the isolated worker validates this JSON again before rendering.
  return body.toString('utf8', 12, end);
}
