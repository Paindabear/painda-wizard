#!/usr/bin/env node
/**
 * Generates installer-assets/logo.png — a 256×256 RGBA badge with a
 * blue-to-violet gradient and a white spark. No dependencies; writes
 * the PNG chunks directly.
 *
 *   node scripts/make-logo.mjs
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZE = 256;
const out = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'installer-assets', 'logo.png');
mkdirSync(dirname(out), { recursive: true });

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

const from = [0x25, 0x63, 0xeb]; // #2563eb
const to = [0x7c, 0x3a, 0xed];   // #7c3aed
const c = SIZE / 2;

// Raw RGBA, one filter byte (0 = none) per scanline.
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  const row = y * (SIZE * 4 + 1);
  raw[row] = 0;
  for (let x = 0; x < SIZE; x++) {
    const i = row + 1 + x * 4;
    const dx = x - c + 0.5;
    const dy = y - c + 0.5;
    const dist = Math.hypot(dx, dy);

    let r = 0, g = 0, b = 0, a = 0;
    if (dist <= 120) {
      const t = (x + y) / (SIZE * 2);
      r = Math.round(from[0] + (to[0] - from[0]) * t);
      g = Math.round(from[1] + (to[1] - from[1]) * t);
      b = Math.round(from[2] + (to[2] - from[2]) * t);
      a = 255;

      // White spark: a plus with a soft diamond center.
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      if (adx + ady <= 34 || (adx <= 9 && ady <= 64) || (ady <= 9 && adx <= 64)) {
        r = g = b = 255;
      }
    }
    raw[i] = r;
    raw[i + 1] = g;
    raw[i + 2] = b;
    raw[i + 3] = a;
  }
}

writeFileSync(out, buildPng(SIZE, SIZE, raw));
console.log(`wrote ${out}`);

function buildPng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rgba, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0, 0);
  return Buffer.concat([len, body, crc]);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
