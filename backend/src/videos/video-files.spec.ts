import { isStoredVideoPath, isUploadType, sniffVideoMime } from './video-files';

describe('isStoredVideoPath', () => {
  it.each([
    'gloss-videos/1797103463144-18224172.mp4',
    'example-videos/a.webm',
    'definition-videos/a.ogg',
    'videos/LSC_-_Cap.mp4',
  ])('accepts %s', (path) => {
    expect(isStoredVideoPath(path)).toBe(true);
  });

  it.each([
    'gloss-videos',
    'gloss-videos/',
    '',
    '../etc/passwd',
    'gloss-videos/../videos/a.mp4',
    'gloss-videos/x.html',
    'gloss-videos/sub/a.mp4',
    'other/a.mp4',
    'https://drive.google.com/file/d/abc/view',
  ])('rejects %s', (path) => {
    expect(isStoredVideoPath(path)).toBe(false);
  });
});

describe('isUploadType', () => {
  it('accepts the three upload folders only', () => {
    expect(['gloss', 'example', 'definition'].every(isUploadType)).toBe(true);
    expect(isUploadType('../x')).toBe(false);
    expect(isUploadType(undefined)).toBe(false);
  });
});

describe('sniffVideoMime', () => {
  it('detects mp4, webm and ogg', () => {
    expect(sniffVideoMime(Buffer.from('\x00\x00\x00\x18ftypmp42', 'latin1'))).toBe('video/mp4');
    expect(sniffVideoMime(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]))).toBe('video/webm');
    expect(sniffVideoMime(Buffer.from('OggS\x00\x02\x00\x00', 'latin1'))).toBe('video/ogg');
  });

  it('rejects anything else', () => {
    expect(sniffVideoMime(Buffer.from('<html><script>alert(1)</script>'))).toBeNull();
    expect(sniffVideoMime(Buffer.alloc(0))).toBeNull();
  });
});
