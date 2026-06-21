// Generates simple solid-circle tray icons (assets/tray-icon.png,
// assets/tray-icon-active.png) with no external image libraries — just raw
// PNG chunk encoding via zlib deflate. Good enough to be visible/clickable;
// swap for real branding later.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 32;
const CENTER = SIZE / 2;
const RADIUS = SIZE / 2 - 2;

function crc32(buf) {
  let c;
  const table = crc32.table || (crc32.table = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })());
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function generateCircleIcon(color) {
  const rowSize = 1 + SIZE * 4;
  const raw = Buffer.alloc(rowSize * SIZE);
  for (let y = 0; y < SIZE; y++) {
    raw[y * rowSize] = 0;
    for (let x = 0; x < SIZE; x++) {
      const dx = x - CENTER + 0.5;
      const dy = y - CENTER + 0.5;
      const inside = Math.sqrt(dx * dx + dy * dy) <= RADIUS;
      const offset = y * rowSize + 1 + x * 4;
      if (inside) {
        raw[offset] = color[0];
        raw[offset + 1] = color[1];
        raw[offset + 2] = color[2];
        raw[offset + 3] = 255;
      } else {
        raw[offset + 3] = 0; // transparent
      }
    }
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);

  return Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, 'tray-icon.png'), generateCircleIcon([79, 70, 229])); // indigo — idle
fs.writeFileSync(path.join(outDir, 'tray-icon-active.png'), generateCircleIcon([245, 158, 11])); // amber — holding active
console.log('Wrote tray-icon.png and tray-icon-active.png');
