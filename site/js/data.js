// Lazy loaders for the preprocessed JSON. All paths are relative so the site
// works from any subpath (e.g. /kanjigenerator/).

const cache = new Map();
function getJSON(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(path).then((r) => {
      if (r.status === 404) return {};
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
      return r.json();
    }).catch((e) => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}

let manifestP;
export const manifest = () => (manifestP ??= getJSON("data/manifest.json"));

// ------------------------------------------------------------ glyphs
const isKana = (cp) => cp >= 0x3041 && cp <= 0x30ff;

export async function loadGlyphs(text) {
  const m = await manifest();
  const chars = [...new Set([...text])].filter((c) => c.trim());
  const files = new Set();
  for (const c of chars) {
    const cp = c.codePointAt(0);
    files.add(isKana(cp) ? "data/glyphs/kana.json" : `data/glyphs/k${String(cp % m.kanjiShards).padStart(2, "0")}.json`);
  }
  const maps = await Promise.all([...files].map(getJSON));
  const out = {};
  for (const c of chars) for (const mp of maps) if (mp[c]) { out[c] = mp[c]; break; }
  return out;
}

// Font outlines (Noto Sans/Serif JP): char -> filled path in a 1000-unit em box.
// Returns { glyphs, vert } where vert holds vertical-writing alternates (small kana, ー).
export async function loadFontGlyphs(text, style) {
  const m = await manifest();
  const chars = [...new Set([...text])].filter((c) => c.trim());
  const files = new Set([`data/fonts/${style}/vert.json`]);
  for (const c of chars) {
    const cp = c.codePointAt(0);
    files.add(isKana(cp) ? `data/fonts/${style}/kana.json` : `data/fonts/${style}/k${String(cp % m.kanjiShards).padStart(2, "0")}.json`);
  }
  const list = [...files];
  const maps = await Promise.all(list.map(getJSON));
  const vert = maps[0];
  const glyphs = {};
  for (const c of chars) for (const mp of maps.slice(1)) if (mp[c]) { glyphs[c] = mp[c]; break; }
  return { glyphs, vert };
}

// ------------------------------------------------------------ meanings
export function normalizeKey(q) {
  return q.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim()
    .replace(/^(to|a|an|the) /, "").replace(/["!?.,;:]+$/, "").trim();
}
const shardKey = (key) => {
  const p = (key + "_").slice(0, 2).replace(/[^a-z]/g, "_");
  return p[0] === "_" ? "__" : p;
};
function singulars(k) {
  const out = [];
  if (/ies$/.test(k)) out.push(k.slice(0, -3) + "y");
  if (/(s|x|z|ch|sh)es$/.test(k)) out.push(k.slice(0, -2));
  if (/s$/.test(k) && !/ss$/.test(k)) out.push(k.slice(0, -1));
  return out;
}

// Returns [{jp, reading, gloss, type, key}] best first.
// type: "c" common word, "w" word, "k" single kanji (KANJIDIC2)
export async function lookupWord(query, limit = 5) {
  const key = normalizeKey(query);
  if (!key) return [];
  const seen = new Set();
  const results = [];
  const take = (rows, k, related = false) => {
    for (const [jp, reading, gloss, type] of rows || []) {
      if (seen.has(jp)) continue;
      seen.add(jp);
      results.push({ jp, reading, gloss, type, key: k, related });
    }
  };
  const candidates = [key, ...singulars(key)];
  for (const k of candidates) take((await getJSON(`data/meanings/${shardKey(k)}.json`))[k], k);
  if (results.length < limit) {
    // related keys in the same shard: "dragon" -> "dragon boat", "fire" -> "fire fighting"
    const shard = await getJSON(`data/meanings/${shardKey(key)}.json`);
    const rel = Object.keys(shard)
      .filter((k) => k !== key && (k.startsWith(key + " ") || k.startsWith(key + "-") || k.endsWith(" " + key)))
      .sort((a, b) => a.length - b.length)
      .slice(0, 12);
    for (const k of rel) take(shard[k].slice(0, 2), k, true);
  }
  return results.slice(0, limit);
}

// ------------------------------------------------------------ cmudict
export async function cmuLookup(word) {
  const c = word[0];
  if (!/[a-z]/.test(c)) return undefined;
  return (await getJSON(`data/cmudict/${c}.json`))[word];
}
