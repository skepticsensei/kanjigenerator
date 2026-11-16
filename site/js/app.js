import { lookupWord, loadGlyphs, loadFontGlyphs, cmuLookup, manifest } from "./data.js";
import { nameToKatakana, toRomaji } from "./kana.js";
import { layout, buildSVG, buildLaserSVG, timings, download, svgBlob, pngBlob } from "./render.js";

const $ = (id) => document.getElementById(id);
const el = {
  form: $("form"), q: $("q"), status: $("status"), results: $("results"),
  wordPanel: $("wordPanel"), namePanel: $("namePanel"), nameResult: $("nameResult"),
  kana: $("kana"), romaji: $("romaji"), sources: $("nameSources"), kanaWarn: $("kanaWarn"),
  stage: $("stage"), caption: $("caption"), play: $("play"), speed: $("speed"), speedOut: $("speedOut"),
  color: $("color"), bg: $("bg"), transparent: $("transparent"), brush: $("brush"),
  width: $("width"), widthOut: $("widthOut"), dlSvg: $("dlSvg"), svgAnim: $("svgAnim"),
  pngSize: $("pngSize"), dlPng: $("dlPng"),
  font: $("font"), strokeGroup: $("strokeGroup"), toolbar: document.querySelector(".toolbar"),
  laserSize: $("laserSize"), laserDim: $("laserDim"), laserMode: $("laserMode"), dlLaser: $("dlLaser"), laserInfo: $("laserInfo"),
};
const DEFAULT_FONT = "gothic-bold";
const isFont = () => el.font.value !== "kanjivg";

const state = {
  mode: "word",
  query: "",
  results: [],
  selected: null,          // { text, reading, romaji, gloss }
  vertical: false,
  playing: false,
  lay: null,
};
let renderToken = 0;
let playTimer = 0;

// ------------------------------------------------------------ helpers
const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const style = () => ({
  color: el.color.value,
  width: parseFloat(el.width.value),
  background: el.transparent.checked ? null : el.bg.value,
  brush: el.brush.checked,
});
const romajiFor = (reading) => reading.split(" / ").map((r) => toRomaji(r, { fromHiragana: /[ぁ-ゖ]/.test(r) })).join(" / ");
function setRadio(attr, value) {
  document.querySelectorAll(`[data-${attr}]`).forEach((b) => b.setAttribute("aria-checked", String(b.dataset[attr] === value)));
}

// ------------------------------------------------------------ URL state (hash keeps deep links 404-safe)
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1) || location.search.slice(1));
  return { mode: p.get("mode") === "name" ? "name" : "word", q: p.get("q") || "", pick: p.get("pick") || "", kana: p.get("kana") || "", v: p.get("v") === "1", font: p.get("font") || "" };
}
function writeHash() {
  const p = new URLSearchParams();
  p.set("mode", state.mode);
  if (state.query) p.set("q", state.query);
  if (state.mode === "word" && state.selected) p.set("pick", state.selected.text);
  if (state.mode === "name" && state.kanaEdited && state.selected) p.set("kana", state.selected.text);
  if (state.vertical) p.set("v", "1");
  if (el.font.value !== DEFAULT_FONT) p.set("font", el.font.value);
  history.replaceState(null, "", "#" + p.toString());
}

// ------------------------------------------------------------ mode
function setMode(mode, { focus = true } = {}) {
  state.mode = mode;
  setRadio("mode", mode);
  el.wordPanel.hidden = mode !== "word";
  el.namePanel.hidden = mode !== "name";
  el.q.placeholder = mode === "word" ? "fire, dragon, peace…" : "Nathan, Christopher…";
  el.q.autocapitalize = mode === "name" ? "words" : "off";
  if (focus) el.q.focus();
}

// ------------------------------------------------------------ word mode
async function runWord(q, pick) {
  el.status.textContent = "Looking up…";
  el.results.innerHTML = "";
  let rows;
  try {
    rows = await lookupWord(q, 5);
  } catch (e) {
    el.status.textContent = "Couldn't load the dictionary data. " + e.message;
    return;
  }
  state.results = rows;
  if (!rows.length) {
    el.status.textContent = `No match for “${q}”. Try a simpler or singular word, or switch to Name mode.`;
    clearStage();
    return;
  }
  const exact = rows.filter((r) => !r.related).length;
  el.status.textContent = exact ? `Top ${rows.length} for “${q}”` : `No exact match. Related entries for “${q}”:`;
  el.results.innerHTML = rows.map((r, i) => `
    <li><button type="button" class="card" data-i="${i}" aria-pressed="false">
      <span class="jp" lang="ja">${escapeHTML(r.jp)}</span>
      <span class="reading"><span class="kana" lang="ja">${escapeHTML(r.reading)}</span><span class="roma">${escapeHTML(romajiFor(r.reading))}</span>
        ${r.type === "k" ? '<span class="badge">kanji</span>' : r.type === "c" ? '<span class="badge common">common</span>' : ""}</span>
      <span class="gloss">${escapeHTML(r.gloss)}${r.related ? ` <em>(${escapeHTML(r.key)})</em>` : ""}</span>
    </button></li>`).join("");
  const idx = Math.max(0, rows.findIndex((r) => r.jp === pick));
  selectCard(idx);
}

function selectCard(i) {
  const r = state.results[i];
  if (!r) return;
  el.results.querySelectorAll(".card").forEach((c) => c.setAttribute("aria-pressed", String(+c.dataset.i === i)));
  state.selected = { text: r.jp, reading: r.reading, romaji: romajiFor(r.reading), gloss: r.gloss };
  writeHash();
  render({ autoplay: true });
}

// ------------------------------------------------------------ name mode
async function runName(q, presetKana) {
  el.nameResult.hidden = false;
  el.romaji.textContent = "…";
  let res;
  try {
    res = await nameToKatakana(q, cmuLookup);
  } catch (e) {
    el.romaji.textContent = "Couldn't load the pronunciation data. " + e.message;
    return;
  }
  el.sources.innerHTML = res.parts.map((p) => p.source === "cmudict"
    ? `<li>${escapeHTML(p.word)}: CMU dictionary <code>${escapeHTML(p.phones)}</code></li>`
    : `<li>${escapeHTML(p.word)}: not in the CMU dictionary, guessed from spelling</li>`).join("");
  state.kanaEdited = !!presetKana && presetKana !== res.kana;
  el.kana.value = presetKana || res.kana;
  updateKana();
}

async function updateKana() {
  const text = el.kana.value.trim();
  el.romaji.textContent = toRomaji(text);
  state.selected = text ? { text, reading: text, romaji: toRomaji(text), gloss: state.query } : null;
  writeHash();
  await render({ autoplay: false });
}

// ------------------------------------------------------------ rendering
function clearStage() {
  state.selected = null;
  el.stage.innerHTML = '<div class="empty">Type a word or a name to begin.</div>';
  el.caption.textContent = "";
}

async function render({ autoplay = false, animate = state.playing } = {}) {
  const sel = state.selected;
  const token = ++renderToken;
  if (!sel) { clearStage(); return; }
  const font = isFont();
  let lay;
  if (font) {
    const { glyphs, vert } = await loadFontGlyphs(sel.text, el.font.value);
    if (token !== renderToken) return;                      // a newer render started
    lay = layout(sel.text, glyphs, { vertical: state.vertical, font: true, vert });
    animate = false;
  } else {
    const glyphs = await loadGlyphs(sel.text);
    if (token !== renderToken) return;
    lay = layout(sel.text, glyphs, { vertical: state.vertical });
    if (autoplay) animate = true;
  }
  state.lay = lay;
  const speed = parseFloat(el.speed.value);
  el.stage.classList.toggle("vertical", state.vertical);
  el.stage.innerHTML = buildSVG(lay, style(), { animate, speed, placeholders: true, idPrefix: "p" + token });
  el.stage.querySelector("svg")?.setAttribute("aria-label", sel.text);
  el.caption.innerHTML = `<span class="jp" lang="ja">${escapeHTML(sel.text)}</span>` +
    (sel.reading !== sel.text ? `<span lang="ja">${escapeHTML(sel.reading)}</span> · ` : "") + escapeHTML(sel.romaji) +
    (sel.gloss && state.mode === "word" ? ` · ${escapeHTML(sel.gloss)}` : "");

  const missing = [...new Set(lay.missing)];
  el.kanaWarn.hidden = !missing.length || state.mode !== "name";
  if (missing.length) el.kanaWarn.textContent = `No ${font ? "outline in this typeface" : "KanjiVG strokes"} for: ${missing.join(" ")}. Those are skipped in exports.`;

  clearTimeout(playTimer);
  state.playing = animate;
  if (animate) {
    el.play.textContent = "↻ Replay";
    playTimer = setTimeout(() => { state.playing = false; }, timings(lay, speed).total * 1000);
  } else {
    el.play.textContent = "▶ Play";
  }
}

function exportLayout() {
  return state.selected ? state.lay : null;
}
function syncFontUI() {
  const font = isFont();
  el.strokeGroup.disabled = !font ? false : true;
  el.toolbar.classList.toggle("is-font", font);
  el.laserInfo.textContent = font
    ? "Solid black closed paths, sized in millimetres, with no strokes, styles or transforms. Opens in LightBurn, xTool Creative Space, Glowforge, Inkscape and Illustrator."
    : "Hand-drawn strokes are converted to filled outlines, and strokes overlap where they cross. For cut/score lines, a font typeface gives cleaner paths.";
}
const fileBase = () => {
  const s = (state.selected?.romaji || "kanji").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w\-]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `${s || "kanji"}${state.vertical ? "-vertical" : ""}`;
};

// ------------------------------------------------------------ events
document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
  if (state.mode === b.dataset.mode) return;
  setMode(b.dataset.mode);
  el.results.innerHTML = ""; el.status.textContent = ""; el.nameResult.hidden = true;
  state.query = ""; clearStage(); writeHash();
}));
document.querySelectorAll("[data-layout]").forEach((b) => b.addEventListener("click", () => {
  state.vertical = b.dataset.layout === "v";
  setRadio("layout", b.dataset.layout);
  writeHash();
  render({ animate: false });
}));

el.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = el.q.value.trim();
  if (!q) return;
  state.query = q;
  state.kanaEdited = false;
  if (state.mode === "word") runWord(q); else runName(q);
});
el.results.addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (card) selectCard(+card.dataset.i);
});
el.kana.addEventListener("input", () => { state.kanaEdited = true; updateKana(); });

el.play.addEventListener("click", () => render({ animate: true }));
el.font.addEventListener("change", () => { syncFontUI(); writeHash(); render({ autoplay: !isFont() }); });
el.dlLaser.addEventListener("click", () => {
  const lay = exportLayout();
  if (!lay) return;
  const size = parseFloat(el.laserSize.value);
  if (!(size > 0)) { el.laserSize.focus(); return; }
  const svg = buildLaserSVG(lay, {
    sizeMM: size, dimension: el.laserDim.value, mode: el.laserMode.value,
    strokeWidth: parseFloat(el.width.value), brush: el.brush.checked,
  });
  if (!svg) return;
  const style = isFont() ? el.font.value : "strokes";
  download(svgBlob(svg), `${fileBase()}-${style}-${size}mm-${el.laserDim.value === "width" ? "w" : "h"}${el.laserMode.value === "outline" ? "-outline" : ""}.svg`);
});
el.speed.addEventListener("input", () => { el.speedOut.textContent = `${el.speed.value}×`; });
el.speed.addEventListener("change", () => { if (state.playing) render({ animate: true }); });
el.width.addEventListener("input", () => { el.widthOut.textContent = el.width.value; render({ animate: false }); });
for (const c of [el.color, el.bg, el.transparent, el.brush]) c.addEventListener("input", () => render({ animate: false }));
el.bg.addEventListener("input", () => { el.transparent.checked = false; });

el.dlSvg.addEventListener("click", () => {
  const lay = exportLayout();
  if (!lay) return;
  const svg = buildSVG(lay, style(), { animate: el.svgAnim.checked, speed: parseFloat(el.speed.value), forExport: true, idPrefix: "kg" });
  download(svgBlob(svg), `${fileBase()}.svg`);
});
el.dlPng.addEventListener("click", async () => {
  const lay = exportLayout();
  if (!lay) return;
  el.dlPng.disabled = true;
  const old = el.dlPng.textContent;
  el.dlPng.textContent = "Rendering…";
  try {
    const size = parseInt(el.pngSize.value, 10);
    const svg = buildSVG(lay, style(), { forExport: true });
    download(await pngBlob(svg, lay, size), `${fileBase()}-${size}.png`);
  } catch (e) {
    alert(e.message + ". Try a smaller size.");
  } finally {
    el.dlPng.disabled = false;
    el.dlPng.textContent = old;
  }
});

// ------------------------------------------------------------ boot / hash navigation
async function applyHash() {
  const h = readHash();
  setMode(h.mode, { focus: false });
  state.vertical = h.v;
  setRadio("layout", h.v ? "v" : "h");
  el.font.value = h.font && [...el.font.options].some((o) => o.value === h.font) ? h.font : DEFAULT_FONT;
  syncFontUI();
  if (h.q) {
    el.q.value = h.q;
    state.query = h.q;
    if (h.mode === "word") await runWord(h.q, h.pick); else await runName(h.q, h.kana);
  } else {
    el.q.value = ""; state.query = ""; el.results.innerHTML = ""; el.status.textContent = "";
    el.nameResult.hidden = true; clearStage();
    el.q.focus();
  }
}
applyHash();
manifest().then((m) => {
  $("dataVersion").textContent = ` Data: KanjiVG ${m.kanjivg}, built ${m.built}.`;
}).catch(() => {});
window.addEventListener("hashchange", applyHash);   // writeHash uses replaceState, so this only fires on real navigation
