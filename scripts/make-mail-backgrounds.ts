/**
 * Generuje jednopikselowe PNG-i w kolorach tła maila (assets/mail/bg-*.png).
 * Tryb ciemny Outlooka przemalowuje kolory tła, ale nie rusza obrazków, więc
 * te kafelki trzymają ciemny motyw. Uruchom po zmianie kolorów w COLORS:
 *   npx tsx scripts/make-mail-backgrounds.ts
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { BACKDROPS, DEFAULT_ASSETS_DIR } from '../src/modules/verification/infrastructure/verification-mail.ts';

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Najmniejszy możliwy PNG: 1x1 piksel, 8 bitów na kanał, bez kanału alfa. */
function onePixelPng(color: string): Buffer {
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8; // głębia bitowa
  header[9] = 2; // typ koloru: RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, ...rgb]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const backdrop of Object.values(BACKDROPS)) {
  const file = path.join(DEFAULT_ASSETS_DIR, backdrop.file);
  writeFileSync(file, onePixelPng(backdrop.color));
  console.log(`${backdrop.color} -> ${file}`);
}
