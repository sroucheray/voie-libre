import { deflateSync } from 'node:zlib';
import { decodePng } from './png-decode';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/**
 * Makes a PNG from pixel rows, filtering each row with the given PNG filter type (0 to 4), so that
 * the decoder is checked against every filter.
 */
export function makePng(
  pixels: number[][],
  width: number,
  channels: 3 | 4,
  filters: number[],
  options: { depth?: number; interlace?: number } = {},
): Buffer {
  const stride = width * channels;
  const rows: Buffer[] = [];
  pixels.forEach((row, y) => {
    const filter = filters[y % filters.length];
    const out = Buffer.alloc(stride + 1);
    out[0] = filter;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? row[i - channels] : 0;
      const up = y > 0 ? pixels[y - 1][i] : 0;
      const upLeft = y > 0 && i >= channels ? pixels[y - 1][i - channels] : 0;
      const p = left + up - upLeft;
      const [pa, pb, pc] = [
        Math.abs(p - left),
        Math.abs(p - up),
        Math.abs(p - upLeft),
      ];
      const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      const predicted = [0, left, up, (left + up) >> 1, paeth][filter];
      out[i + 1] = (row[i] - predicted) & 0xff;
    }
    rows.push(out);
  });
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(pixels.length, 4);
  header[8] = options.depth ?? 8;
  header[9] = channels === 3 ? 2 : 6;
  header[12] = options.interlace ?? 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const rgb = [
  [10, 20, 30, 200, 100, 50, 0, 255, 128],
  [11, 22, 33, 190, 110, 60, 5, 250, 120],
  [12, 25, 35, 180, 120, 70, 9, 245, 133],
  [90, 80, 70, 60, 50, 40, 30, 20, 10],
];

describe('decodePng', () => {
  it.each([0, 1, 2, 3, 4])('reads RGB rows filtered with type %i', (filter) => {
    const png = decodePng(makePng(rgb, 3, 3, [filter]));
    expect(png).toMatchObject({ width: 3, height: 4, channels: 3 });
    expect([...png.data]).toEqual(rgb.flat());
  });

  it('reads rows that use a different filter each', () => {
    const png = decodePng(makePng(rgb, 3, 3, [4, 3, 2, 1]));
    expect([...png.data]).toEqual(rgb.flat());
  });

  it('reads RGBA', () => {
    const rgba = [
      [1, 2, 3, 255, 4, 5, 6, 255],
      [7, 8, 9, 255, 10, 11, 12, 128],
    ];
    const png = decodePng(makePng(rgba, 2, 4, [4]));
    expect(png.channels).toBe(4);
    expect([...png.data]).toEqual(rgba.flat());
  });

  it('refuses what is not a PNG, an interlaced image and other depths', () => {
    expect(() => decodePng(Buffer.from('not a png at all'))).toThrow(
      'Not a PNG',
    );
    expect(() => decodePng(makePng(rgb, 3, 3, [0], { interlace: 1 }))).toThrow(
      'Unsupported',
    );
    expect(() => decodePng(makePng(rgb, 3, 3, [0], { depth: 16 }))).toThrow(
      'Unsupported',
    );
  });

  it('refuses a truncated file', () => {
    const png = makePng(rgb, 3, 3, [0]);
    expect(() => decodePng(png.subarray(0, png.length - 20))).toThrow();
  });
});
