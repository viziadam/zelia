import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Uploaded files (product photos). A directory outside the build, a volume in production. */
export const uploadRoot = (): string => path.resolve(process.env.UPLOAD_DIR || './uploads');
export const FILES_URL_PREFIX = '/files/';
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageKind = 'jpg' | 'png' | 'webp';

/** What the bytes really are (the browser-supplied type and file name are not trusted). SVG is refused on purpose. */
export function sniffImage(buf: Uint8Array): ImageKind | null {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (
    buf.length > 12 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  )
    return 'png';
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.slice(from, to));
  if (buf.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  return null;
}

const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
export const mimeFor = (name: string): string | null => MIME[path.extname(name).slice(1)] ?? null;

/** Stores an image under `folder` with a random name; returns the public URL path. */
export async function saveImage(
  folder: 'products' | 'categories' | 'banners' | 'site' | 'social',
  bytes: Uint8Array,
  kind: ImageKind,
) {
  const name = `${randomBytes(12).toString('hex')}.${kind}`;
  const dir = path.join(uploadRoot(), folder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), bytes);
  return `${FILES_URL_PREFIX}${folder}/${name}`;
}

/** Resolves a URL path below /files/ to a file path, refusing anything that escapes the upload folder. */
export function resolveUpload(segments: string[]): string | null {
  if (
    segments.length !== 2 ||
    segments.some((s) => !/^[A-Za-z0-9._-]+$/.test(s) || s.startsWith('.'))
  ) {
    return null;
  }
  return path.join(uploadRoot(), ...segments);
}

export const readUpload = (file: string) => readFile(file);

export async function deleteUploadByUrl(url: string): Promise<void> {
  if (!url.startsWith(FILES_URL_PREFIX)) return; // seed/placeholder images live in /public
  const file = resolveUpload(url.slice(FILES_URL_PREFIX.length).split('/'));
  if (file) await rm(file, { force: true });
}
