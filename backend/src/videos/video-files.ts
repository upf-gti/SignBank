// Same folders and extensions nginx serves under /lscassets; `videos/` holds legacy imports.
const STORED_VIDEO_PATH = /^(?:gloss-|example-|definition-)?videos\/[\w.-]+\.(?:mp4|m4v|webm|ogg|ogv|mov)$/i;

export function isStoredVideoPath(path: string): boolean {
  return STORED_VIDEO_PATH.test(path) && !path.includes('..');
}

export const UPLOAD_TYPES = ['gloss', 'example', 'definition'] as const;
export type UploadType = (typeof UPLOAD_TYPES)[number];

export function isUploadType(value: unknown): value is UploadType {
  return typeof value === 'string' && (UPLOAD_TYPES as readonly string[]).includes(value);
}

export const UPLOAD_EXTENSION_BY_MIME: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/ogg': '.ogg',
};

// Detects the container from the first bytes so a file only labelled as video is rejected.
export function sniffVideoMime(head: Buffer): string | null {
  if (head.length >= 8 && head.toString('ascii', 4, 8) === 'ftyp') return 'video/mp4';
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  if (head.length >= 4 && head.toString('ascii', 0, 4) === 'OggS') return 'video/ogg';
  return null;
}
