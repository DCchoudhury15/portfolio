/**
 * The needles of the pine, about a quarter of a million of them. A 2D canvas needs a second to stroke
 * that many lines, and the page cannot move in the meantime. Here the pixels of each needle are worked
 * out directly, for one strip of the tree at a time: that takes a fifth of the time, and the page can
 * draw in between. (WebGL would be faster still, but Chrome on phones allows only eight WebGL canvases
 * on a page, and the others need them all.)
 */

const SHADES = [[3, 4, 3], [4, 5, 4], [6, 9, 7]]; // near-black greens, darkest first
// The same with steps in between, as numbers that can be written into a picture.
const tones = Array.from({ length: 17 }, (_, i) => [0, 1, 2].reduce((all, c) => {
  const s = Math.min(1, i >> 3), at = i / 8 - s;
  return all | (Math.round(SHADES[s][c] + (SHADES[s + 1][c] - SHADES[s][c]) * at) << (8 * c));
}, 0));
const WIDTH = 1.3; // of one needle
const PILE = 48; // the needles are sorted into piles by height, so each strip of the tree draws only its own
const REACH = 14; // how far a needle can stick out of its pile

export function needleBox() {
  const piles = SHADES.map((): number[][] => []); // by shade, then by height: both ends of each needle, one after the other
  return {
    add(shade: number, x: number, y: number, toX: number, toY: number) {
      (piles[shade][Math.max(0, Math.floor(y / PILE))] ??= []).push(x, y, toX, toY);
    },

    /** Gives a function that shows the needles from one height on, always on the same canvas. Sizes are
        in pixels, and `scale` pixels are one unit of the needles. */
    brush(width: number, height: number, scale: number) {
      const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d")!;
      canvas.width = width; canvas.height = height;
      // How much of each pixel is covered, and which shade it has there (times the cover).
      const image = ctx.createImageData(width, height), pixels = new Uint32Array(image.data.buffer);
      const cover = new Float32Array(width * height), ink = new Float32Array(width * height);
      const edge = (WIDTH / 2) * scale + 0.5, faint = edge < 1 ? (2 * edge - 1) / (edge * edge) : 1; // needles thinner than a pixel are fainter

      const draw = (shade: number, ax: number, ay: number, bx: number, by: number) => {
        const dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy || 1, half = (edge * Math.sqrt(long)) / Math.abs(dy || 1e-6), slope = dx / (dy || 1e-6);
        const left = Math.max(0, Math.floor(Math.min(ax, bx) - edge)), right = Math.min(width, Math.ceil(Math.max(ax, bx) + edge));
        const top = Math.max(0, Math.floor(Math.min(ay, by) - edge)), bottom = Math.min(height, Math.ceil(Math.max(ay, by) + edge));
        for (let y = top; y < bottom; y++) {
          const py = y + 0.5 - ay, mid = ax + py * slope, to = Math.min(right, mid + half + 1); // only the pixels next to the line
          for (let x = Math.max(left, Math.floor(mid - half)); x < to; x++) {
            const i = y * width + x, free = 1 - cover[i];
            if (free < 0.004) continue;
            // How far the middle of this pixel is from the needle.
            const px = x + 0.5 - ax, t = Math.max(0, Math.min(1, (px * dx + py * dy) / long));
            const far = (px - t * dx) ** 2 + (py - t * dy) ** 2;
            if (far >= edge * edge) continue;
            const a = Math.min(1, edge - Math.sqrt(far)) * faint * free;
            cover[i] += a; ink[i] += shade * a;
          }
        }
      };

      return (top: number) => {
        cover.fill(0); ink.fill(0);
        const from = Math.max(0, Math.floor((top / scale - REACH) / PILE)), to = Math.ceil(((top + height) / scale + REACH) / PILE);
        // From the front to the back, so whatever is covered already costs no time.
        for (let shade = SHADES.length - 1; shade >= 0; shade--) piles[shade].slice(from, to).forEach((p) => {
          for (let i = 0; i < p.length; i += 4) draw(shade, p[i] * scale, p[i + 1] * scale - top, p[i + 2] * scale, p[i + 3] * scale - top);
        });
        for (let i = 0; i < cover.length; i++) {
          const c = cover[i];
          pixels[i] = c && (tones[Math.round((ink[i] / c) * 8)] | (Math.round(c * 255) << 24));
        }
        ctx.putImageData(image, 0, 0);
        return canvas;
      };
    },
  };
}
