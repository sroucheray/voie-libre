import { inflateSync } from 'node:zlib';

/** A decoded 8-bit image: `channels` bytes per pixel (3 for RGB, 4 for RGBA), rows top to bottom. */
export interface DecodedPng {
  width: number;
  height: number;
  channels: 3 | 4;
  data: Uint8Array;
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The Paeth predictor of the PNG filters: whichever of left, up and up-left is closest to their sum. */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/**
 * Reads the pixels of a PNG. Only what terrain tiles are made of is supported: 8 bits per channel,
 * RGB or RGBA, no interlacing; anything else throws. The CRCs are not checked.
 */
export function decodePng(file: Buffer): DecodedPng {
  if (file.length < 8 || !file.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error('Not a PNG file');
  }
  let width = 0;
  let height = 0;
  let channels: 3 | 4 | null = null;
  const parts: Buffer[] = [];
  let offset = 8;
  while (offset + 8 <= file.length) {
    const length = file.readUInt32BE(offset);
    const type = file.toString('latin1', offset + 4, offset + 8);
    const body = file.subarray(offset + 8, offset + 8 + length);
    if (body.length < length) throw new Error('Truncated PNG');
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8];
      const colorType = body[9];
      const interlace = body[12];
      if (depth !== 8 || (colorType !== 2 && colorType !== 6) || interlace) {
        throw new Error(
          'Unsupported PNG: only 8-bit RGB or RGBA, not interlaced',
        );
      }
      channels = colorType === 2 ? 3 : 4;
    } else if (type === 'IDAT') {
      parts.push(body);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (!channels || width === 0 || height === 0)
    throw new Error('PNG without a header');

  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  if (raw.length !== (stride + 1) * height)
    throw new Error('PNG data of the wrong size');

  const data = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = y * stride;
    const source = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? data[line + i - channels] : 0;
      const up = y > 0 ? data[line - stride + i] : 0;
      const upLeft =
        y > 0 && i >= channels ? data[line - stride + i - channels] : 0;
      let predicted: number;
      switch (filter) {
        case 0:
          predicted = 0;
          break;
        case 1:
          predicted = left;
          break;
        case 2:
          predicted = up;
          break;
        case 3:
          predicted = (left + up) >> 1;
          break;
        case 4:
          predicted = paeth(left, up, upLeft);
          break;
        default:
          throw new Error(`Unknown PNG filter ${filter}`);
      }
      data[line + i] = (raw[source + i] + predicted) & 0xff;
    }
  }
  return { width, height, channels, data };
}
