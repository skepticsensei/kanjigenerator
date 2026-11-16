// Build combined SVGs from KanjiVG stroke paths, with stroke-order animation,
// an optional tapered "brush" look, and SVG/PNG export.

export const CELL = 109;          // KanjiVG viewBox is 0 0 109 109
const PAD = 8;
const BASE_SPEED = 110;           // glyph units per second at 1x
const SMALL_KANA = new Set([..."ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ"]);
const SVGNS = "http://www.w3.org/2000/svg";
const FONT_SCALE = `scale(${CELL / 1000})`;   // font outlines are in a 1000-unit em box

export const FONT_COMMENT =
  "<!--\n  Made with Kanji Generator - https://nathanhimes.com/kanjigenerator/\n" +
  "  Glyph outlines from Noto Sans JP / Noto Serif JP, (c) Adobe, SIL Open Font License 1.1.\n-->\n";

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
// glyphs: char -> stroke array (KanjiVG) or, with font=true, char -> outline path (1000-unit em)
export function layout(text, glyphs, { vertical = false, font = false, vert = {} } = {}) {
  const items = [];
  let pos = 0;
  for (const ch of text) {
    if (!ch.trim()) { pos += CELL / 2; continue; }
    const x = vertical ? 0 : pos;
    const y = vertical ? pos : 0;
    if (font) {
      const outline = (vertical && vert[ch]) || glyphs[ch] || null;
      items.push({ ch, x, y, inner: FONT_SCALE, outline, strokes: null });
    } else {
      let inner = "";
      if (vertical && SMALL_KANA.has(ch)) inner = "translate(13,-21)";                  // small kana sit top-right
      if (vertical && (ch === "ー" || ch === "〜")) inner = `rotate(90 ${CELL / 2} ${CELL / 2})`;
      items.push({ ch, x, y, inner, strokes: glyphs[ch] || null });
    }
    pos += CELL;
  }
  const len = Math.max(pos, CELL);
  return {
    items,
    width: (vertical ? CELL : len) + PAD * 2,
    height: (vertical ? len : CELL) + PAD * 2,
    font,
    missing: items.filter((i) => !i.strokes && !i.outline).map((i) => i.ch),
  };
}

// ------------------------------------------------------------ brush outline
const smooth = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
function brushWidth(t, W) {
  return W * (0.55 + 0.45 * smooth(0, 0.14, t)) * (1 - 0.72 * smooth(0.55, 1, t));
}
const f1 = (n) => Math.round(n * 10) / 10;

export function brushOutline(d, W, uniform = false) {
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
    const w = (uniform ? W : brushWidth(i / n, W)) / 2;
    left.push([pts[i].x - ty * w, pts[i].y + tx * w]);
    right.push([pts[i].x + ty * w, pts[i].y - tx * w]);
  }
  const rEnd = f1((uniform ? W : brushWidth(1, W)) / 2), rStart = f1((uniform ? W : brushWidth(0, W)) / 2);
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
  const T = animate && !lay.font ? timings(lay, speed) : null;
  const parts = [];
  let defs = "";
  const anim = (row, si) => animate
    ? ` pathLength="1" class="kg-s" style="animation-duration:${row[si].dur.toFixed(3)}s;animation-delay:${row[si].delay.toFixed(3)}s"`
    : "";

  let gi = 0;
  lay.items.forEach((it, ci) => {
    const tr = `translate(${it.x + PAD},${it.y + PAD})` + (it.inner ? ` ${it.inner}` : "");
    if (it.outline) {
      parts.push(`<path transform="translate(${it.x + PAD},${it.y + PAD}) ${it.inner}" d="${it.outline}"/>`);
      return;
    }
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

  const paint = style.brush || lay.font
    ? `fill="${style.color}" stroke="none"`
    : `fill="none" stroke="${style.color}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"`;
  const css = T
    ? `<style>@keyframes kg-draw{0%{stroke-dashoffset:1;opacity:0}1%{opacity:1}100%{stroke-dashoffset:0;opacity:1}}` +
      `.kg-s{stroke-dasharray:1 1;stroke-dashoffset:1;animation-name:kg-draw;animation-timing-function:ease-in-out;animation-fill-mode:both}</style>`
    : "";
  const bg = style.background ? `<rect width="100%" height="100%" fill="${style.background}"/>` : "";
  const size = forExport ? ` width="${lay.width}" height="${lay.height}"` : "";
  return (forExport ? `<?xml version="1.0" encoding="UTF-8"?>\n${lay.font ? "" : ATTRIBUTION_COMMENT}` : "") +
    (forExport && lay.font ? FONT_COMMENT : "") +
    `<svg xmlns="${SVGNS}" viewBox="0 0 ${lay.width} ${lay.height}"${size} role="img">` +
    css + (defs ? `<defs>${defs}</defs>` : "") + bg +
    `<g ${paint}>${parts.join("")}</g></svg>`;
}

// ------------------------------------------------------------ laser-ready SVG
// Affine matrices [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
function parseTransform(t) {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, fn, args] of t.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const a = args.split(/[\s,]+/).filter(Boolean).map(Number);
    if (fn === "translate") m = mul(m, [1, 0, 0, 1, a[0], a[1] || 0]);
    else if (fn === "scale") m = mul(m, [a[0], 0, 0, a[1] ?? a[0], 0, 0]);
    else if (fn === "rotate") {
      const r = (a[0] * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), cx = a[1] || 0, cy = a[2] || 0;
      m = mul(m, [1, 0, 0, 1, cx, cy]);
      m = mul(m, [cos, sin, -sin, cos, 0, 0]);
      m = mul(m, [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
}

// Apply a uniform-scale/rotate/translate matrix to an absolute path (M L H V C S Q T A Z).
// Output contains only M L C S Q T A Z, so every coordinate is explicit.
function transformPath(d, m, digits = 3) {
  const tok = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
  const scale = Math.hypot(m[0], m[1]);
  const fmt = (v) => { const r = +v.toFixed(digits); return Object.is(r, -0) ? "0" : String(r); };
  const pt = (x, y) => `${fmt(m[0] * x + m[2] * y + m[4])},${fmt(m[1] * x + m[3] * y + m[5])}`;
  let out = "", i = 0, cmd = "", cx = 0, cy = 0, sx = 0, sy = 0;
  const num = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
    if (cmd !== cmd.toUpperCase()) throw new Error("relative path commands not supported: " + cmd);
    switch (cmd) {
      case "M": cx = num(); cy = num(); sx = cx; sy = cy; out += "M" + pt(cx, cy); cmd = "L"; break;
      case "L": cx = num(); cy = num(); out += "L" + pt(cx, cy); break;
      case "H": cx = num(); out += "L" + pt(cx, cy); break;
      case "V": cy = num(); out += "L" + pt(cx, cy); break;
      case "C": { const a = [num(), num(), num(), num(), num(), num()]; cx = a[4]; cy = a[5];
        out += "C" + pt(a[0], a[1]) + " " + pt(a[2], a[3]) + " " + pt(a[4], a[5]); break; }
      case "S": case "Q": { const a = [num(), num(), num(), num()]; cx = a[2]; cy = a[3];
        out += cmd + pt(a[0], a[1]) + " " + pt(a[2], a[3]); break; }
      case "T": cx = num(); cy = num(); out += "T" + pt(cx, cy); break;
      case "A": { const rx = num(), ry = num(), rot = num(), la = num(), sw = num(); cx = num(); cy = num();
        out += `A${fmt(rx * scale)},${fmt(ry * scale)} ${fmt(rot)} ${la} ${sw} ${pt(cx, cy)}`; break; }
      case "Z": out += "Z"; cx = sx; cy = sy; break;
      default: throw new Error("unsupported path command " + cmd);
    }
  }
  return out;
}

/**
 * Clean SVG for laser engravers / cutters: one closed, filled <path> per character,
 * no strokes, CSS, masks, transforms or background; coordinates in millimetres.
 * opts: { sizeMM, dimension: "height"|"width", marginMM, mode: "fill"|"outline",
 *         strokeWidth, brush }  (strokeWidth/brush only apply to the KanjiVG style)
 */
export function buildLaserSVG(lay, opts) {
  const { sizeMM = 50, dimension = "height", marginMM = 0, mode = "fill", strokeWidth = 3, brush = false } = opts;
  const chars = [];
  for (const it of lay.items) {
    let local = [];
    if (it.outline) local = [it.outline];
    else if (it.strokes) local = it.strokes.map((d) => brushOutline(d, brush ? strokeWidth * 2.3 : strokeWidth, !brush));
    if (!local.length) continue;
    const m = parseTransform(`translate(${it.x},${it.y}) ${it.inner || ""}`);
    chars.push({ ch: it.ch, d: local.map((d) => transformPath(d, m, 4)).join("") });
  }
  if (!chars.length) return null;
  // exact bounding box of the artwork via the browser's geometry engine
  const p = measurePath();
  p.setAttribute("d", chars.map((c) => c.d).join(""));
  const bb = p.getBBox();
  const s = sizeMM / (dimension === "width" ? bb.width : bb.height);
  const fit = [s, 0, 0, s, marginMM - bb.x * s, marginMM - bb.y * s];
  const W = +(bb.width * s + 2 * marginMM).toFixed(3), H = +(bb.height * s + 2 * marginMM).toFixed(3);
  const paint = mode === "outline"
    ? 'fill="none" stroke="#000000" stroke-width="0.1"'
    : 'fill="#000000" fill-rule="nonzero" stroke="none"';
  const paths = chars.map((c, i) => `  <path id="char-${i + 1}" ${paint} d="${transformPath(c.d, fit, 3)}"/>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n` + (lay.font ? FONT_COMMENT : ATTRIBUTION_COMMENT) +
    `<svg xmlns="${SVGNS}" version="1.1" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">\n${paths}\n</svg>\n`;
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
