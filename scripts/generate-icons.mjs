import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function createOrbPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2;
  const cy = size / 2;
  const orbR = size * 0.36;

  // Aurora colors (#8B5CF6 -> #EC4899 -> #F97316)
  const c1 = [139, 92, 246];
  const c2 = [236, 72, 153];
  const c3 = [249, 115, 22];
  const bg = [244, 245, 247];

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      const orbAlpha = 1 - smoothstep(orbR - 1.5, orbR + 1.5, dist);
      if (orbAlpha > 0) {
        const gradT = Math.max(0, Math.min(1, (dx / orbR + dy / orbR) * 0.35 + 0.5));
        let or, og, ob;
        if (gradT < 0.5) {
          const t = gradT / 0.5;
          or = lerp(c1[0], c2[0], t);
          og = lerp(c1[1], c2[1], t);
          ob = lerp(c1[2], c2[2], t);
        } else {
          const t = (gradT - 0.5) / 0.5;
          or = lerp(c2[0], c3[0], t);
          og = lerp(c2[1], c3[1], t);
          ob = lerp(c2[2], c3[2], t);
        }

        // Subtle soft white highlight
        const hl = Math.max(0, 1 - Math.hypot(dx + orbR * 0.3, dy + orbR * 0.35) / (orbR * 0.9));
        or = Math.min(255, or + hl * 28);
        og = Math.min(255, og + hl * 28);
        ob = Math.min(255, ob + hl * 28);

        // Two glowing white eyes
        const eyeY = cy - orbR * 0.05;
        const eyeOffsetX = orbR * 0.27;
        const eyeRx = orbR * 0.11;
        const eyeRy = orbR * 0.14;

        const dLeft = Math.hypot((x - (cx - eyeOffsetX)) / eyeRx, (y - eyeY) / eyeRy);
        const dRight = Math.hypot((x - (cx + eyeOffsetX)) / eyeRx, (y - eyeY) / eyeRy);
        const eyeAlpha = 1 - smoothstep(0.85, 1.15, Math.min(dLeft, dRight));

        or = lerp(or, 255, eyeAlpha);
        og = lerp(og, 255, eyeAlpha);
        ob = lerp(ob, 255, eyeAlpha);

        r = Math.round(lerp(r, or, orbAlpha));
        g = Math.round(lerp(g, og, orbAlpha));
        b = Math.round(lerp(b, ob, orbAlpha));
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.writeFileSync(path.join(PUBLIC_DIR, 'icon-192.png'), createOrbPng(192));
fs.writeFileSync(path.join(PUBLIC_DIR, 'icon-512.png'), createOrbPng(512));
fs.writeFileSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), createOrbPng(180));
console.log('Generated PWA icons in public/');
