// purple-monkey-intents/sprite.js — Pure-JS 2D rasterizer for the Purple Monkey X11 shaped mascot
// Produces a BGRX pixel buffer (for X11 PutImage) + SHAPE bounding rectangles (like xeyes).

const WIDTH = 240;
const HEIGHT = 264;

const BUTTONS = [
  { id: 'send-file', label: 'SEND', x: 14, y: 204, w: 66, h: 24 },
  { id: 'joke', label: 'JOKE', x: 87, y: 204, w: 66, h: 24 },
  { id: 'alert', label: 'ALERT', x: 160, y: 204, w: 66, h: 24 },
  { id: 'speak', label: 'SPEAK', x: 42, y: 234, w: 74, h: 24 },
  { id: 'hide', label: 'HIDE', x: 124, y: 234, w: 74, h: 24 },
];

// Minimal 5x7 uppercase/punctuation bitmap font (each row is 5 bits, MSB on left)
const FONT_5X7 = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '!': [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00000, 0b00100],
  '?': [0b01110, 0b10001, 0b00010, 0b00100, 0b00100, 0b00000, 0b00100],
  '.': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b01100, 0b01100],
  ',': [0b00000, 0b00000, 0b00000, 0b00000, 0b00100, 0b00100, 0b01000],
  ':': [0b00000, 0b00100, 0b00100, 0b00000, 0b00100, 0b00100, 0b00000],
  '-': [0b00000, 0b00000, 0b00000, 0b11111, 0b00000, 0b00000, 0b00000],
  '/': [0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b00000, 0b00000],
  '0': [0b01110, 0b10011, 0b10101, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  '3': [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b01110, 0b10000, 0b11110, 0b10001, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00001, 0b01110],
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  B: [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  C: [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  D: [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  G: [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01110],
  H: [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  I: [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  J: [0b00111, 0b00010, 0b00010, 0b00010, 0b10010, 0b10010, 0b01100],
  K: [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  M: [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  O: [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  P: [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  Q: [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  V: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  Y: [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  Z: [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
};

function createCanvas(w, h) {
  const rgba = new Uint8Array(w * h * 4);

  function setPixel(x, y, r, g, b, a = 255) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= w || iy < 0 || iy >= h) return;
    const idx = (iy * w + ix) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  }

  function fillRect(x, y, rw, rh, col) {
    const [r, g, b, a = 255] = col;
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(w, Math.ceil(x + rw));
    const y1 = Math.min(h, Math.ceil(y + rh));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        setPixel(px, py, r, g, b, a);
      }
    }
  }

  function fillRoundedRect(x, y, rw, rh, rad, col, borderCol = null) {
    const [r, g, b, a = 255] = col;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.ceil(x + rw);
    const y1 = Math.ceil(y + rh);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const dx = Math.max(x0 + rad - px, 0, px - (x1 - 1 - rad));
        const dy = Math.max(y0 + rad - py, 0, py - (y1 - 1 - rad));
        const dist = Math.hypot(dx, dy);
        if (dist <= rad) {
          const isBorder = borderCol && (dist >= rad - 1.4 || px <= x0 + 1 || px >= x1 - 2 || py <= y0 + 1 || py >= y1 - 2);
          const c = isBorder ? borderCol : [r, g, b, a];
          setPixel(px, py, c[0], c[1], c[2], c[3] ?? 255);
        }
      }
    }
  }

  function fillEllipse(cx, cy, rx, ry, col, outlineCol = null) {
    const [r, g, b, a = 255] = col;
    const x0 = Math.max(0, Math.floor(cx - rx - 2));
    const x1 = Math.min(w - 1, Math.ceil(cx + rx + 2));
    const y0 = Math.max(0, Math.floor(cy - ry - 2));
    const y1 = Math.min(h - 1, Math.ceil(cy + ry + 2));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const nx = (px - cx) / rx;
        const ny = (py - cy) / ry;
        const d = nx * nx + ny * ny;
        if (d <= 1.0) {
          if (outlineCol && d >= 0.84) {
            setPixel(px, py, outlineCol[0], outlineCol[1], outlineCol[2], outlineCol[3] ?? 255);
          } else {
            setPixel(px, py, r, g, b, a);
          }
        }
      }
    }
  }

  function fillTriangle(ax, ay, bx, by, cx, cy, col) {
    const [r, g, b, a = 255] = col;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    const edge = (px, py, x1, y1, x2, y2) => (px - x1) * (y2 - y1) - (py - y1) * (x2 - x1);
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const e1 = edge(px, py, ax, ay, bx, by);
        const e2 = edge(px, py, bx, by, cx, cy);
        const e3 = edge(px, py, cx, cy, ax, ay);
        const hasNeg = e1 < 0 || e2 < 0 || e3 < 0;
        const hasPos = e1 > 0 || e2 > 0 || e3 > 0;
        if (!(hasNeg && hasPos)) {
          setPixel(px, py, r, g, b, a);
        }
      }
    }
  }

  function drawLine(x0, y0, x1, y1, col, thickness = 2) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const px = x0 + ((x1 - x0) * i) / steps;
      const py = y0 + ((y1 - y0) * i) / steps;
      fillEllipse(px, py, thickness / 2, thickness / 2, col);
    }
  }

  function drawText(text, x, y, col, scale = 1) {
    const str = String(text || '').toUpperCase();
    let cx = Math.round(x);
    for (const ch of str) {
      const glyph = FONT_5X7[ch] || FONT_5X7[' '];
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        for (let bit = 0; bit < 5; bit++) {
          if (bits & (1 << (4 - bit))) {
            fillRect(cx + bit * scale, y + row * scale, scale, scale, col);
          }
        }
      }
      cx += 6 * scale;
    }
  }

  return { rgba, setPixel, fillRect, fillRoundedRect, fillEllipse, fillTriangle, drawLine, drawText };
}

function wrapSpeechLines(text, maxChars = 30, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = next;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current.slice(0, maxChars));
  }
  return lines;
}

function renderMascotBuffer({ state = 'idle', speechText = 'DROP A FILE ON ME!', hoveredButton = null } = {}) {
  const c = createCanvas(WIDTH, HEIGHT);

  // Palette
  const PURPLE_DARK = [74, 29, 133];
  const PURPLE_MAIN = [124, 58, 237];
  const PURPLE_LIGHT = [167, 139, 250];
  const FACE_TAN = [243, 210, 179];
  const EAR_PINK = [216, 162, 232];
  const WHITE = [255, 255, 255];
  const BLACK = [24, 16, 36];
  const CREAM = [255, 251, 235];
  const DOC_BLUE = [96, 165, 250];
  const DOC_GRAY = [100, 116, 139];
  const DOC_FOLD = [203, 213, 225];
  const GOLD = [250, 204, 21];

  // 1. Speech bubble at top
  if (speechText) {
    c.fillRoundedRect(10, 6, WIDTH - 20, 46, 10, CREAM, PURPLE_DARK);
    // Bubble tail pointing to monkey head
    c.fillTriangle(110, 51, 132, 51, 120, 64, PURPLE_DARK);
    c.fillTriangle(113, 50, 129, 50, 120, 60, CREAM);
    const lines = wrapSpeechLines(speechText, 32, 3);
    lines.forEach((line, idx) => {
      c.drawText(line, 20, 14 + idx * 12, BLACK, 1);
    });
  }

  // 2. Purple Monkey mascot (centered around x=120, y=132)
  const cx = 120;

  // Tail curling out to the left
  c.drawLine(82, 164, 56, 152, PURPLE_DARK, 10);
  c.drawLine(56, 152, 48, 132, PURPLE_DARK, 9);
  c.drawLine(48, 132, 60, 122, PURPLE_DARK, 8);
  c.drawLine(82, 164, 56, 152, PURPLE_MAIN, 6);
  c.drawLine(56, 152, 48, 132, PURPLE_MAIN, 5);
  c.drawLine(48, 132, 60, 122, PURPLE_MAIN, 4);

  // Feet
  c.fillEllipse(cx - 22, 186, 17, 10, PURPLE_MAIN, PURPLE_DARK);
  c.fillEllipse(cx + 22, 186, 17, 10, PURPLE_MAIN, PURPLE_DARK);

  // Torso & belly
  c.fillEllipse(cx, 154, 42, 36, PURPLE_MAIN, PURPLE_DARK);
  c.fillEllipse(cx, 158, 26, 24, PURPLE_LIGHT);

  // Ears
  c.fillEllipse(cx - 42, 98, 15, 16, PURPLE_MAIN, PURPLE_DARK);
  c.fillEllipse(cx - 42, 98, 8, 9, EAR_PINK);
  c.fillEllipse(cx + 42, 98, 15, 16, PURPLE_MAIN, PURPLE_DARK);
  c.fillEllipse(cx + 42, 98, 8, 9, EAR_PINK);

  // Head + tuft
  c.fillEllipse(cx, 66, 10, 9, PURPLE_MAIN, PURPLE_DARK);
  c.fillEllipse(cx - 8, 70, 8, 7, PURPLE_MAIN, PURPLE_DARK);
  c.fillEllipse(cx, 98, 39, 34, PURPLE_MAIN, PURPLE_DARK);

  // Face mask & muzzle
  c.fillEllipse(cx - 13, 94, 15, 14, FACE_TAN);
  c.fillEllipse(cx + 13, 94, 15, 14, FACE_TAN);
  c.fillEllipse(cx, 110, 26, 16, FACE_TAN);

  // Eyes
  c.fillEllipse(cx - 12, 93, 8, 10, WHITE, BLACK);
  c.fillEllipse(cx + 12, 93, 8, 10, WHITE, BLACK);
  c.fillEllipse(cx - 11, 94, 4, 5, BLACK);
  c.fillEllipse(cx + 11, 94, 4, 5, BLACK);
  c.fillEllipse(cx - 13, 91, 2, 2, WHITE);
  c.fillEllipse(cx + 9, 91, 2, 2, WHITE);

  // Nose & big grin
  c.fillEllipse(cx - 4, 105, 2, 2, PURPLE_DARK);
  c.fillEllipse(cx + 4, 105, 2, 2, PURPLE_DARK);
  c.drawLine(cx - 13, 114, cx - 5, 118, BLACK, 2.5);
  c.drawLine(cx - 5, 118, cx + 5, 118, BLACK, 2.5);
  c.drawLine(cx + 5, 118, cx + 13, 114, BLACK, 2.5);

  if (state === 'holding-doc') {
    // Both arms raised holding a crisp white document!
    c.drawLine(cx - 34, 144, cx - 44, 152, PURPLE_DARK, 15);
    c.drawLine(cx - 34, 144, cx - 44, 152, PURPLE_MAIN, 11);
    c.drawLine(cx + 34, 144, cx + 46, 142, PURPLE_DARK, 15);
    c.drawLine(cx + 34, 144, cx + 46, 142, PURPLE_MAIN, 11);

    // White document held in front-right paw
    const dx = cx + 10;
    const dy = 114;
    const dw = 50;
    const dh = 62;
    c.fillRect(dx, dy, dw, dh, PURPLE_DARK);
    c.fillRect(dx + 2, dy + 2, dw - 4, dh - 4, WHITE);
    // Dog-ear folded corner (top-right)
    c.fillTriangle(dx + dw - 14, dy + 2, dx + dw - 2, dy + 2, dx + dw - 2, dy + 14, DOC_FOLD);
    c.drawLine(dx + dw - 14, dy + 2, dx + dw - 14, dy + 14, DOC_GRAY, 1.5);
    c.drawLine(dx + dw - 14, dy + 14, dx + dw - 2, dy + 14, DOC_GRAY, 1.5);
    // Blue header stripe + text lines on document
    c.fillRect(dx + 8, dy + 10, 22, 6, DOC_BLUE);
    c.fillRect(dx + 8, dy + 22, 34, 3, DOC_GRAY);
    c.fillRect(dx + 8, dy + 30, 30, 3, DOC_GRAY);
    c.fillRect(dx + 8, dy + 38, 34, 3, DOC_GRAY);
    c.fillRect(dx + 8, dy + 46, 20, 3, DOC_GRAY);

    // Paws gripping the document edges
    c.fillEllipse(dx + 2, dy + 36, 10, 9, FACE_TAN, PURPLE_DARK);
    c.fillEllipse(dx + dw - 2, dy + 34, 10, 9, FACE_TAN, PURPLE_DARK);

    // Gold sparkle near the document
    c.drawLine(dx + dw + 8, dy + 2, dx + dw + 8, dy + 14, GOLD, 2);
    c.drawLine(dx + dw + 2, dy + 8, dx + dw + 14, dy + 8, GOLD, 2);
  } else {
    // Idle: left arm resting on hip, right arm waving cheerfully
    c.drawLine(cx - 34, 144, cx - 48, 162, PURPLE_DARK, 15);
    c.drawLine(cx - 34, 144, cx - 48, 162, PURPLE_MAIN, 11);
    c.fillEllipse(cx - 48, 165, 9, 8, FACE_TAN, PURPLE_DARK);

    c.drawLine(cx + 34, 144, cx + 54, 122, PURPLE_DARK, 15);
    c.drawLine(cx + 34, 144, cx + 54, 122, PURPLE_MAIN, 11);
    c.fillEllipse(cx + 56, 118, 10, 9, FACE_TAN, PURPLE_DARK);
  }

  // 3. Clickable buttons at the bottom
  for (const btn of BUTTONS) {
    const isHover = hoveredButton === btn.id;
    const fill = isHover ? GOLD : PURPLE_MAIN;
    const textCol = isHover ? BLACK : WHITE;
    c.fillRoundedRect(btn.x, btn.y, btn.w, btn.h, 6, fill, PURPLE_DARK);
    const labelW = btn.label.length * 6 - 1;
    const tx = btn.x + Math.floor((btn.w - labelW) / 2);
    const ty = btn.y + Math.floor((btn.h - 7) / 2);
    c.drawText(btn.label, tx, ty, textCol, 1);
  }

  // Convert RGBA -> BGRX (4 bytes per pixel for X11 ZPixmap) + compute SHAPE scanline rectangles
  const bgrx = Buffer.alloc(WIDTH * HEIGHT * 4);
  const shapeRects = [];

  for (let y = 0; y < HEIGHT; y++) {
    let runStart = -1;
    for (let x = 0; x < WIDTH; x++) {
      const idx = (y * WIDTH + x) * 4;
      const r = c.rgba[idx];
      const g = c.rgba[idx + 1];
      const b = c.rgba[idx + 2];
      const a = c.rgba[idx + 3];

      bgrx[idx] = b;
      bgrx[idx + 1] = g;
      bgrx[idx + 2] = r;
      bgrx[idx + 3] = 0;

      const opaque = a > 127;
      if (opaque && runStart === -1) {
        runStart = x;
      } else if (!opaque && runStart !== -1) {
        shapeRects.push([runStart, y, x - runStart, 1]);
        runStart = -1;
      }
    }
    if (runStart !== -1) {
      shapeRects.push([runStart, y, WIDTH - runStart, 1]);
    }
  }

  return { width: WIDTH, height: HEIGHT, bgrx, shapeRects };
}

function hitTestButton(x, y) {
  for (const btn of BUTTONS) {
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      return btn;
    }
  }
  return null;
}

module.exports = {
  WIDTH,
  HEIGHT,
  BUTTONS,
  renderMascotBuffer,
  hitTestButton,
};
