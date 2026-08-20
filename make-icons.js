// Generates icons/icon{16,32,48,128}.png. Run with: node make-icons.js
// No image library: shapes are sampled in normalized coordinates and written
// out as raw PNG via zlib, so the icon is regenerable from source.
const zlib = require("zlib");
const fs = require("fs");

const RED = [217, 48, 37];
const WHITE = [255, 255, 255];
const GRAY = [154, 160, 166];

// Inside a rounded rect? Distance to the rect shrunk by r must be within r.
function inRoundRect(x, y, x0, y0, x1, y1, r) {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return Math.hypot(x - cx, y - cy) <= r;
}

// Topmost shape covering this point, or null for transparent.
function shapeAt(x, y) {
  for (let i = 0; i < 3; i++) {
    const top = 0.36 + i * 0.16;
    if (inRoundRect(x, y, 0.32, top, i === 2 ? 0.55 : 0.68, top + 0.07, 0.035)) return RED;
  }
  if (inRoundRect(x, y, 0.22, 0.2, 0.78, 0.87, 0.06)) return WHITE;
  if (inRoundRect(x, y, 0.37, 0.09, 0.63, 0.25, 0.045)) return GRAY;
  if (inRoundRect(x, y, 0.02, 0.02, 0.98, 0.98, 0.19)) return RED;
  return null;
}

// 4x4 supersample per pixel gives antialiasing at every size from one code path.
function render(size) {
  const px = Buffer.alloc(size * size * 4);
  const S = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, hits = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const c = shapeAt((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size);
          if (c) { r += c[0]; g += c[1]; b += c[2]; hits++; }
        }
      }
      const o = (y * size + x) * 4;
      if (hits) {
        px[o] = r / hits; px[o + 1] = g / hits; px[o + 2] = b / hits;
        px[o + 3] = Math.round((hits / (S * S)) * 255);
      }
    }
  }
  return px;
}

function png(size, px) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter type: none
    px.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const b = Buffer.alloc(body.length + 8);
    b.writeUInt32BE(data.length, 0);
    body.copy(b, 4);
    b.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = 6; // truecolour with alpha
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

fs.mkdirSync("icons", { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const file = `icons/icon${size}.png`;
  fs.writeFileSync(file, png(size, render(size)));
  console.log(file);
}
