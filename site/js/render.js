// Build combined SVGs from KanjiVG stroke paths, with stroke-order animation,
// an optional tapered "brush" look, and SVG/PNG export.

export const CELL = 109;          // KanjiVG viewBox is 0 0 109 109
const PAD = 8;
const BASE_SPEED = 110;           // glyph units per second at 1x
const SMALL_KANA = new Set([..."ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ"]);
const SVGNS = "http://www.w3.org/2000/svg";

export const ATTRIBUTION_COMMENT =
  "<!--\n  Made with Kanji Generator - https://nathanhimes.com/kanjigenerator/\n" +
  "  Stroke data: KanjiVG (http://kanjivg.tagaini.net), Copyright (C) Ulrich Apel and contributors,\n" +
  "  licensed under Creative Commons Attribution-Share Alike 3.0\n" +
  "  (https://creativecommons.org/licenses/by-sa/3.0/). This image is a derivative work\n" +
  "  and may be distributed only under the same or a similar license.\n-->\n";

// ------------------------------------------------------------ measuring (needs DOM)
let measurer;
const lenCache = new Map();
function measurePath() {
  if (!measurer) {
    const svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden";
    measurer = document.createElementNS(SVGNS, "path");
    svg.appendChild(measurer);
    document.body.appendChild(svg);
  }
  return measurer;
}
export function pathLength(d) {
  if (!lenCache.has(d)) {
    const p = measurePath();
    p.setAttribute("d", d);
    lenCache.set(d, p.getTotalLength());
  }
  return lenCache.get(d);
}

// ------------------------------------------------------------ layout
export function layout(text, glyphs, { vertical = false } = {}) {
  const items = [];
  let pos = 0;
  for (const ch of text) {
    if (!ch.trim()) { pos += CELL / 2; continue; }
    const x = vertical ? 0 : pos;
    const y = vertical ? pos : 0;
    let inner = "";
    if (vertical && SMALL_KANA.has(ch)) inner = "translate(13,-21)";                    // small kana sit top-right
    if (vertical && (ch === "ー" || ch === "〜")) inner = `rotate(90 ${CELL / 2} ${CELL / 2})`;
    items.push({ ch, x, y, inner, strokes: glyphs[ch] || null });
    pos += CELL;
  }
  const len = Math.max(pos, CELL);
  return {
    items,
    width: (vertical ? CELL : len) + PAD * 2,
    height: (vertical ? len : CELL) + PAD * 2,
    missing: items.filter((i) => !i.strokes).map((i) => i.ch),
  };
}

// ------------------------------------------------------------ brush outline
const smooth = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
function brushWidth(t, W) {
  return W * (0.55 + 0.45 * smooth(0, 0.14, t)) * (1 - 0.72 * smooth(0.55, 1, t));
}
const f1 = (n) => Math.round(n * 10) / 10;

export function brushOutline(d, W) {
  const p = measurePath();
  p.setAttribute("d", d);
  const L = p.getTotalLength();
  const n = Math.max(12, Math.min(140, Math.ceil(L / 1.2)));
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(p.getPointAtLength((L * i) / n));
  const left = [], right = [];
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const m = Math.hypot(tx, ty) || 1;
    tx /= m; ty /= m;
    const w = brushWidth(i / n, W) / 2;
    left.push([pts[i].x - ty * w, pts[i].y + tx * w]);
    right.push([pts[i].x + ty * w, pts[i].y - tx * w]);
  }
  const rEnd = f1(brushWidth(1, W) / 2), rStart = f1(brushWidth(0, W) / 2);
  const P = (q) => `${f1(q[0])},${f1(q[1])}`;
  let s = `M${P(left[0])}`;
  for (let i = 1; i <= n; i++) s += `L${P(left[i])}`;
  s += `A${rEnd},${rEnd} 0 0 1 ${P(right[n])}`;
  for (let i = n - 1; i >= 0; i--) s += `L${P(right[i])}`;
  s += `A${rStart},${rStart} 0 0 1 ${P(left[0])}Z`;
  return s;
}

// ------------------------------------------------------------ timing
export function timings(lay, speed = 1) {
  const out = [];
  let t = 0.15;
  for (const it of lay.items) {
    if (!it.strokes) continue;
    const row = [];
    for (const d of it.strokes) {
      const dur = Math.max(0.12, pathLength(d) / (BASE_SPEED * speed));
      row.push({ delay: t, dur });
      t += dur + 0.12 / speed;
    }
    out.push(row);
    t += 0.3 / speed;
  }
  return { perChar: out, total: t };
}

// ------------------------------------------------------------ SVG
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/**
 * style: { color, width, background (null = transparent), brush }
 * opts:  { animate, speed, placeholders, idPrefix, forExport }
 */
export function buildSVG(lay, style, opts = {}) {
  const { animate = false, speed = 1, placeholders = false, idPrefix = "kg", forExport = false } = opts;
  const W = style.width;
  const T = animate ? timings(lay, speed) : null;
  const parts = [];
  let defs = "";
  const anim = (row, si) => animate
    ? ` pathLength="1" class="kg-s" style="animation-duration:${row[si].dur.toFixed(3)}s;animation-delay:${row[si].delay.toFixed(3)}s"`
    : "";

  let gi = 0;
  lay.items.forEach((it, ci) => {
    const tr = `translate(${it.x + PAD},${it.y + PAD})` + (it.inner ? ` ${it.inner}` : "");
    if (!it.strokes) {
      if (placeholders) {
        parts.push(`<g transform="${tr}" class="kg-missing"><rect x="8" y="8" width="93" height="93" rx="6" fill="none" stroke="currentColor" stroke-dasharray="4 4" opacity=".35"/>` +
          `<text x="54.5" y="76" text-anchor="middle" font-size="60" fill="currentColor" opacity=".35">${esc(it.ch)}</text></g>`);
      }
      return;
    }
    const row = T ? T.perChar[gi] : null;
    gi++;
    let g = "";
    it.strokes.forEach((d, si) => {
      if (style.brush) {
        const outline = brushOutline(d, W * 2.3);
        if (animate) {
          const id = `${idPrefix}-m${ci}-${si}`;
          defs += `<mask id="${id}" maskUnits="userSpaceOnUse" x="-20" y="-20" width="149" height="149"><path d="${d}" fill="none" stroke="#fff" stroke-width="${f1(W * 3.2)}" stroke-linecap="round" stroke-linejoin="round"${anim(row, si)}/></mask>`;
          g += `<path d="${outline}" mask="url(#${id})"/>`;
        } else {
          g += `<path d="${outline}"/>`;
        }
      } else {
        g += `<path d="${d}"${anim(row, si)}/>`;
      }
    });
    parts.push(`<g transform="${tr}">${g}</g>`);
  });

  const paint = style.brush
    ? `fill="${style.color}" stroke="none"`
    : `fill="none" stroke="${style.color}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"`;
  const css = animate
    ? `<style>@keyframes kg-draw{0%{stroke-dashoffset:1;opacity:0}1%{opacity:1}100%{stroke-dashoffset:0;opacity:1}}` +
      `.kg-s{stroke-dasharray:1 1;stroke-dashoffset:1;animation-name:kg-draw;animation-timing-function:ease-in-out;animation-fill-mode:both}</style>`
    : "";
  const bg = style.background ? `<rect width="100%" height="100%" fill="${style.background}"/>` : "";
  const size = forExport ? ` width="${lay.width}" height="${lay.height}"` : "";
  return (forExport ? `<?xml version="1.0" encoding="UTF-8"?>\n${ATTRIBUTION_COMMENT}` : "") +
    `<svg xmlns="${SVGNS}" viewBox="0 0 ${lay.width} ${lay.height}"${size} role="img">` +
    css + (defs ? `<defs>${defs}</defs>` : "") + bg +
    `<g ${paint}>${parts.join("")}</g></svg>`;
}

// ------------------------------------------------------------ export
export function download(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function svgBlob(svg) {
  return new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
}

// Rasterise a static export SVG; `longest` is the longest side in pixels.
export async function pngBlob(svg, lay, longest) {
  const scale = longest / Math.max(lay.width, lay.height);
  const w = Math.round(lay.width * scale), h = Math.round(lay.height * scale);
  const url = URL.createObjectURL(svgBlob(svg));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("Could not rasterise SVG")); img.src = url; });
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Canvas too large for this browser"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
