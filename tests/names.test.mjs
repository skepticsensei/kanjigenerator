// Run: node tests/names.test.mjs   (uses site/data/cmudict, so build the data first)
import { readFileSync } from "node:fs";
import { nameToKatakana, toRomaji, spellingToKatakana } from "../site/js/kana.js";

const cache = {};
const lookup = async (w) => {
  const s = w[0];
  cache[s] ??= JSON.parse(readFileSync(new URL(`../site/data/cmudict/${s}.json`, import.meta.url)));
  return cache[s][w];
};

// [input, expected katakana] - expected values are the conventional spellings
const CASES = [
  ["Nathan", "ネイサン"], ["Christopher", "クリストファー"], ["Weatherford", "ウェザーフォード"],
  ["Jack", "ジャック"], ["Scott", "スコット"], ["Peter", "ピーター"], ["Michael", "マイケル"],
  ["Thompson", "トンプソン"], ["Jackson", "ジャクソン"], ["Mitchell", "ミッチェル"], ["Paul", "ポール"],
  ["Claire", "クレア"], ["Brian", "ブライアン"], ["Matthew", "マシュー"], ["Robert", "ロバート"],
  ["Smith", "スミス"], ["Rebecca", "レベッカ"], ["Max", "マックス"], ["John", "ジョン"],
  ["Laura", "ローラ"], ["Rachel", "レイチェル"], ["Kathy", "キャシー"], ["Howard", "ハワード"],
  ["Cameron", "キャメロン"], ["Gavin", "ギャビン"], ["Todd", "トッド"], ["Victor", "ビクター"],
  ["Jennifer", "ジェニファー"], ["Edward", "エドワード"], ["Teresa", "テレサ"],
];
let pass = 0;
for (const [name, want] of CASES) {
  const r = await nameToKatakana(name, lookup);
  const ok = r.kana === want;
  pass += ok;
  console.log(`${ok ? "ok  " : "DIFF"} ${name.padEnd(12)} ${r.kana.padEnd(10)} ${toRomaji(r.kana).padEnd(14)} ${ok ? "" : "want " + want}  [${r.parts.map(p => p.source + (p.phones ? ": " + p.phones : "")).join(", ")}]`);
}
console.log(`\n${pass}/${CASES.length} match the conventional spelling`);
console.log("\nspelling fallback (not using CMUdict):");
for (const w of ["Nathan", "Zorblax", "Kaitlyn", "Brooke", "Jaxon", "Weatherford"]) console.log(" ", w.padEnd(12), spellingToKatakana(w), toRomaji(spellingToKatakana(w)));
console.log("\nromaji:", ["へいわ", "りゅう", "ぶじゅつ", "とうきょう", "がっこう", "しんいち"].map(k => k + "=" + toRomaji(k, { fromHiragana: true })).join("  "));
