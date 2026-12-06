# purple-monkey-intents/sprite.js

## Purpose
A pure-JS 2D rasterizer for the purple monkey mascot. It draws a 240×264 frame — speech bubble, the monkey in an `idle` or `holding-doc` pose, and five labeled buttons — into an in-memory RGBA canvas, then converts it to a BGRX pixel buffer for X11 `PutImage` plus per-scanline SHAPE bounding rectangles for the non-rectangular (xeyes-style) cutout. No X11, no dependencies, no I/O: pure pixel math and a built-in bitmap font.

## Role in the architecture
The drawing layer of `mascot-window.js`: `createMascotWindow` calls `renderMascotBuffer` on every state/hover change (and on `Expose`), calls `hitTestButton` on every button press/motion, and sizes its window from `WIDTH`/`HEIGHT`. The `BUTTONS` rectangles define the mascot's clickable control surface — the same ids (`send-file`/`joke`/`alert`/`speak`/`hide`) that `index.js`'s `onButtonAction` dispatches on. `tests/test_intent_routing_policies.js` also requires `renderMascotBuffer` directly to assert on the rendered output.

## Key exports / public API
- `WIDTH` — 240 (canvas/window width, px).
- `HEIGHT` — 264 (canvas/window height, px).
- `BUTTONS` — five rectangles `{id, label, x, y, w, h}`: `send-file` SEND (14,204, 66×24), `joke` JOKE (87,204, 66×24), `alert` ALERT (160,204, 66×24), `speak` SPEAK (42,234, 74×24), `hide` HIDE (124,234, 74×24).
- `renderMascotBuffer({state='idle', speechText='DROP A FILE ON ME!', hoveredButton=null})` — pure, synchronous, no I/O. Returns `{width, height, bgrx, shapeRects}`: `bgrx` is a `WIDTH*HEIGHT*4` BGRX buffer (byte-swapped for X11 ZPixmap) and `shapeRects` are `[x, y, w, 1]` opaque runs (alpha > 127) per scanline, in YXBanded order.
- `hitTestButton(x, y)` — the first button containing `(x, y)` (inclusive bounds), else `null`.
- Internal: `createCanvas(w, h)` (Uint8Array RGBA plus `setPixel`/`fillRect`/`fillRoundedRect` (with border)/`fillEllipse` (with outline)/`fillTriangle` (sign-test)/`drawLine`/`drawText`), `wrapSpeechLines(text, maxChars=30, maxLines=3)`, and `FONT_5X7` (5×7 bitmap font covering space, punctuation, digits 0–9, A–Z; `drawText` uppercases input).

## Behavior
- Frame layout, top to bottom: speech bubble (cream rounded rect with dark border at (10,6) 220×46 plus a tail triangle, wrapped text max 3 lines, scale-1 font), the monkey centered around x=120 (tail polylines stroked twice — dark underlay then lighter over, feet, torso with light belly, ears with pink inner, head plus tuft, tan face mask and muzzle, eyes with highlights, nose, grin), and the button row (hovered button fills gold with black text, unhovered purple with white text, labels centered).
- `state === 'holding-doc'` swaps the pose for raised arms gripping a white 50×62 document (dog-ear folded corner, blue header stripe, gray text lines, tan paws) plus a gold sparkle; otherwise `idle`: left arm on hip, right arm waving.
- The RGBA→BGRX pass writes each pixel as `b,g,r,0` and, per scanline, collapses runs of opaque pixels into 1-px-tall rectangles — the same runs `mascot-window.js` feeds to `Shape.Rectangles(Shape.Op.Set, Shape.Kind.Bounding, …)`, so the window's cutout exactly matches the drawn monkey.

## Dependencies
- Imports: none (zero-dependency plain JS; uses only `Buffer`).
- Used by: `purple-monkey-intents/mascot-window.js` (`WIDTH`, `HEIGHT`, `renderMascotBuffer`, `hitTestButton`), `tests/test_intent_routing_policies.js` (`renderMascotBuffer`), and the `modules` sync manifest (`./purple-monkey-intents/sprite.js`).

## Notes
- Everything is immediate-mode pixel math with no caching; a full 240×264 redraw is cheap enough that the window repaints the whole frame on any state/hover change.
- `drawLine` is "ellipse dots along a segment" (thickness is the ellipse radius), which is why tail/limb strokes are drawn twice for an outline effect.
- Buttons are mouse-only geometry (no keyboard focus); programmatic entry is via `onButtonAction` in `index.js`.
- Text is uppercased and limited to the 5×7 glyph set — unknown glyphs render as spaces, so speech text effectively displays uppercase.
